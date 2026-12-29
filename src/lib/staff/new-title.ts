// A film, or one disc of a TV season, that staff add by hand. The shop shows it as soon as it has a poster (posters.ts).
import { and, eq, isNotNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { discs, titles } from "@/db/schema";
import { audit } from "@/lib/audit";
import { titleChanged } from "@/lib/catalog/search-index";
import { isDiscFormat } from "@/lib/catalog/types";
import { change, Refused, type Actor, type Database, type Done, type No } from "./box-tx";
import { cost, factValues, makeCopies, MOST_NEW_COPIES, type TitleFacts } from "./stock";

export type NewTitle = TitleFacts & {
  kind: string; seasonNumber: number | null; discNumber: number | null; episodes: string | null;
  format: string; replacementCents: number; copies: number;
};

/** The address of a title: "Breakfast at Tiffany's" is breakfast-at-tiffanys. A name without any letter we can use is "title". */
export function slugOf(name: string): string {
  const plain = name.normalize("NFKD").replace(/[\u0300-\u036f'\u2018\u2019]/g, "").toLowerCase().replaceAll("&", " and ");
  return plain.replace(/[^a-z0-9]+/g, "-").slice(0, 90).replace(/^-+|-+$/g, "") || "title";
}

const part = (value: number | null, what: string): number => {
  if (value === null || !Number.isInteger(value) || value < 1 || value > 99) throw new Refused(`Enter the ${what} number, 1 to 99.`);
  return value;
};

export async function addTitle(actor: Actor, input: NewTitle, database: Database = db()): Promise<(Done & { slug: string }) | No> {
  let id = "";
  const result = await change(database, async (tx) => {
    const values = factValues(input);
    if (input.kind !== "movie" && input.kind !== "show") throw new Refused("Choose movie or TV disc.");
    if (!isDiscFormat(input.format)) throw new Refused("Choose a format.");
    const replacementCents = cost(input.replacementCents);
    if (!Number.isInteger(input.copies) || input.copies < 0 || input.copies > MOST_NEW_COPIES) throw new Refused(`Enter how many copies you have, 0 to ${MOST_NEW_COPIES}.`);
    if (values.comingSoon && input.copies > 0) throw new Refused("A title that is coming soon has no copies yet. Enter 0 copies, or untick coming soon.");
    const base = slugOf(values.name);
    // Two people who add the same title at the same moment take turns here, so the second one sees the first.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`title:${base}`}))`);
    const taken = async (slug: string) => slug === "new" || (await tx.select({ id: titles.id }).from(titles).where(eq(titles.slug, slug))).length > 0;

    let slug = base;
    let series: Partial<typeof titles.$inferInsert> = {};
    if (input.kind === "show") {
      const [seasonNumber, discNumber] = [part(input.seasonNumber, "season"), part(input.discNumber, "disc")];
      const ofSeries = and(eq(titles.kind, "show"), sql`lower(${titles.seriesName}) = lower(${values.name})`);
      const [known] = await tx.select({ seriesSlug: titles.seriesSlug, seriesName: titles.seriesName }).from(titles).where(ofSeries).limit(1);
      const seriesSlug = known?.seriesSlug ?? base;
      slug = `${seriesSlug}-s${seasonNumber}-d${discNumber}`;
      if (await taken(slug)) throw new Refused(`${values.name}, season ${seasonNumber}, disc ${discNumber} is already in the list. Search for it and add a format or copies there.`);
      // The discs of one season share the picture of the box.
      const [sister] = await tx.select({ posterKey: titles.posterKey, posterColor: titles.posterColor, backdropKey: titles.backdropKey }).from(titles).where(and(eq(titles.seriesSlug, seriesSlug), eq(titles.seasonNumber, seasonNumber), isNotNull(titles.posterKey))).limit(1);
      series = { ...sister, seriesSlug, seriesName: known?.seriesName ?? values.name, seasonNumber, discNumber, episodes: input.episodes?.trim().slice(0, 100) || null };
    } else {
      const same = and(eq(titles.kind, "movie"), sql`lower(${titles.name}) = lower(${values.name})`, sql`${titles.year} is not distinct from ${values.year}`, sql`lower(coalesce(${titles.label}, '')) = lower(${values.label ?? ""})`);
      if ((await tx.select({ id: titles.id }).from(titles).where(same).limit(1)).length) throw new Refused(`${values.name}${values.year ? ` (${values.year})` : ""} is already in the list. Search for it and add a format or copies there. Another edition needs its own label.`);
      if (await taken(slug)) slug = `${base}-${values.year ?? 2}`;
      for (let n = 2; await taken(slug); n += 1) slug = `${base}-${values.year ?? "edition"}-${n}`;
    }

    const [title] = await tx.insert(titles).values({ ...values, ...series, slug, kind: input.kind, source: "choovie" }).returning({ id: titles.id, posterKey: titles.posterKey });
    const [disc] = await tx.insert(discs).values({ titleId: title!.id, format: input.format, replacementCents, previewData: false }).returning({ id: discs.id });
    const codes = await makeCopies(tx, disc!.id, input.copies);
    await audit(tx, { actorId: actor.id, action: "title.added", entity: "title", entityId: title!.id, data: { title: values.name, format: input.format, count: codes.length } });
    id = title!.id;
    return { ok: true as const, slug, message: title!.posterKey ? `${values.name} is in the shop.` : `${values.name} is added. The shop shows it as soon as it has a poster.` };
  });
  if (result.ok) await titleChanged(id);
  return result;
}
