// Loads plans, the 20OFF code and data/catalog into Postgres: npm run db:seed
// Safe to repeat: it updates titles by slug, adds missing discs and copies, and never touches copies that exist.
// deploy.sh runs it when the catalog files changed, so what staff changed always wins: a hidden title stays hidden, a fact somebody edited
// or a poster somebody uploaded stays as it is (read from the audit log), a title staff added is left alone, and a disc whose facts are
// confirmed (previewData = false) keeps its facts and its copies.
import { readFile } from "node:fs/promises";
import path from "node:path";
import { and, eq, sql } from "drizzle-orm";
import { closeDb, db } from "../src/db";
import { auditLog, discCopies, discountCodes, discs, plans as planTable, titles } from "../src/db/schema";
import { isDiscFormat } from "../src/lib/catalog/types";
import { plans } from "../src/lib/plans";
import { newDiscCode } from "../src/lib/rentals/codes";
import { catalogDir, type PosterRecord, type SourceTitle } from "./catalog-source";

const REPLACEMENT: Record<string, number> = { "4K UHD": 2999, "Blu-Ray": 1999, "Blu-Ray + Blu-Ray 3D": 2999, DVD: 1499 };
const sortName = (name: string) => name.toLowerCase().replace(/^(the|a|an) /, "");

/** Which fields of which title a person changed in the staff area. */
async function editedFields(database: Pick<ReturnType<typeof db>, "select">): Promise<Map<string, Set<string>>> {
  const edits = await database.select({ id: auditLog.entityId, data: auditLog.data }).from(auditLog).where(and(eq(auditLog.entity, "title"), eq(auditLog.action, "title.edited")));
  const fields = new Map<string, Set<string>>();
  for (const { id, data } of edits) {
    const changed = (data as { changed?: string[] } | null)?.changed ?? [];
    fields.set(id, new Set([...(fields.get(id) ?? []), ...changed]));
  }
  return fields;
}
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

async function main() {
  const source = JSON.parse(await readFile(path.join(catalogDir(), "titles.json"), "utf8")) as SourceTitle[];
  const posters = JSON.parse(await readFile(path.join(catalogDir(), "posters.json"), "utf8")) as Record<string, PosterRecord>;
  const database = db();
  let changed = 0;
  await database.transaction(async (tx) => {
    for (const { slug, name, priceCents, discsPerMonth, atATime, ordersPerMonth, popular = false } of plans) {
      const values = { name, priceCents, discsPerMonth, atATime, ordersPerMonth, popular };
      await tx.insert(planTable).values({ slug, ...values }).onConflictDoUpdate({ target: planTable.slug, set: values });
    }
    await tx.insert(discountCodes).values({ code: "20OFF", description: "20% off the first month", percentOff: 20 }).onConflictDoNothing();
    const present = new Map((await tx.select().from(titles)).map((row) => [row.slug, row]));
    const edited = await editedFields(tx);
    const start = Date.parse("2026-12-26T12:00:00Z");
    for (const [index, item] of source.entries()) {
      const poster = posters[item.slug];
      const values = {
        name: item.name, sortName: sortName(item.name), kind: item.kind, year: item.year, tagline: item.tagline ?? null, synopsis: item.synopsis,
        rating: item.rating, runtimeMinutes: item.runtimeMinutes, genres: item.genres, director: item.director, cast: item.cast,
        label: item.label ?? null, trailerUrl: item.trailerUrl ?? null, reviewsUrl: item.reviewsUrl ?? null,
        seriesSlug: item.seriesSlug ?? null, seriesName: item.seriesName ?? null, seasonNumber: item.seasonNumber ?? null,
        discNumber: item.discNumber ?? null, episodes: item.episodes ?? null, tmdbId: item.tmdbId ?? null, imdbId: item.imdbId ?? null,
        tvdbId: item.tvdbId ?? null, posterKey: poster?.key ?? null, posterColor: poster?.color ?? null, backdropKey: poster?.backdrop ?? null, popularity: item.popularity ?? 0,
        comingSoon: item.comingSoon === true, releaseDate: item.releaseDate ? new Date(`${item.releaseDate}T00:00:00Z`) : null,
        source: item.source ?? "repo",
      };
      const addedAt = item.addedAt ? new Date(item.addedAt) : new Date(start - index * 3_600_000);
      const old = present.get(item.slug);
      if (old?.source === "choovie") continue; // Staff added this title themselves, so it is theirs, with its discs and copies.
      let id = old?.id;
      if (!old) [id] = (await tx.insert(titles).values({ slug: item.slug, addedAt, ...values }).returning({ id: titles.id })).map((row) => row.id);
      else {
        const news = Object.entries({ ...values, addedAt }).filter(([name, value]) => !edited.get(old.id)?.has(name) && !same(value, old[name as keyof typeof old]));
        // A row without news keeps its time of change: the staff form uses it to notice that somebody else saved.
        if (news.length) await tx.update(titles).set({ ...Object.fromEntries(news), updatedAt: new Date() }).where(eq(titles.id, old.id));
        if (!news.length) changed -= 1;
      }
      changed += 1;
      for (const disc of item.formats) {
        if (!isDiscFormat(disc.format)) throw new Error(`${item.slug}: unknown format ${disc.format}`);
        const facts = { features: disc.features ?? [], replacementCents: disc.replacementCents ?? REPLACEMENT[disc.format]!, previewData: disc.previewData ?? true };
        await tx
          .insert(discs)
          .values({ titleId: id!, format: disc.format, ...facts })
          .onConflictDoUpdate({ target: [discs.titleId, discs.format], set: facts, setWhere: eq(discs.previewData, true) });
        const [saved] = await tx.select({ id: discs.id, previewData: discs.previewData }).from(discs).where(and(eq(discs.titleId, id!), eq(discs.format, disc.format)));
        if (!saved!.previewData && facts.previewData) continue; // Counted by staff.
        const [{ have }] = await tx.select({ have: sql<number>`count(*)`.mapWith(Number) }).from(discCopies).where(eq(discCopies.discId, saved!.id));
        // Titles that are not out yet have no copies to rent.
        const missing = (item.comingSoon ? 0 : (disc.copies ?? 3)) - have!;
        for (let i = 0; i < missing; i += 1) {
          for (let made = false; !made; ) {
            made = (await tx.insert(discCopies).values({ discId: saved!.id, code: newDiscCode(), previewData: facts.previewData }).onConflictDoNothing({ target: discCopies.code }).returning({ id: discCopies.id })).length > 0;
          }
        }
      }
    }
  });
  console.log(`Catalog: ${plans.length} plans, ${source.length} titles, ${changed} new or changed, ${source.filter((item) => !posters[item.slug]).length} without a poster (not listed).`);
  await closeDb();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
