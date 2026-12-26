import { and, eq, inArray, sql } from "drizzle-orm";
import { db, type DbOrTx } from "@/db";
import { discCopies, discs, titles } from "@/db/schema";
import { cleanText } from "@/lib/text";
import { FORMATS, type DiscFormat } from "@/lib/catalog/types";
import { isComingSoon, releaseDay } from "@/lib/catalog/release";
import type { DiscState, DiscView, FormatOption } from "./disc-view";

export { discName, type DiscState, type DiscView } from "./disc-view";

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export const isUuid = (value: unknown): value is string => typeof value === "string" && uuidPattern.test(value);

/** Facts and stock of discs, keyed by disc id. Unknown ids are simply missing. */
export async function readDiscs(ids: readonly string[], reader: DbOrTx = db()): Promise<Map<string, DiscView>> {
  const wanted = ids.filter(isUuid);
  if (wanted.length === 0) return new Map();
  const rows = await reader
    .select({
      discId: discs.id,
      format: discs.format,
      slug: titles.slug,
      name: titles.name,
      kind: titles.kind,
      season: titles.seasonNumber,
      number: titles.discNumber,
      posterKey: titles.posterKey,
      posterColor: titles.posterColor,
      hidden: titles.hidden,
      comingSoon: titles.comingSoon,
      releaseDate: titles.releaseDate,
      available: sql<number>`(select count(*) from ${discCopies} where ${discCopies.discId} = ${discs.id} and ${discCopies.status} = 'available')`.mapWith(Number),
    })
    .from(discs)
    .innerJoin(titles, eq(discs.titleId, titles.id))
    .where(inArray(discs.id, wanted));
  return new Map(
    rows.map((row) => {
      const state: DiscState = row.hidden ? "gone" : isComingSoon(row) ? "soon" : row.available > 0 ? "ready" : "out";
      const view: DiscView = {
        discId: row.discId,
        slug: row.slug,
        name: row.name,
        discLabel: labelOf(row.kind, row.season, row.number),
        format: row.format,
        posterKey: row.posterKey,
        posterColor: row.posterColor,
        state,
        releaseDay: state === "soon" ? releaseDay(row.releaseDate) : null,
      };
      return [row.discId, view];
    }),
  );
}

export function labelOf(kind: string, season: number | null, number: number | null): string | null {
  if (kind !== "show" || season === null) return null;
  return number === null ? `Season ${season}` : `Season ${season}, disc ${number}`;
}

/** The formats a title has, with stock, keyed by slug. In the order 4K, Blu-ray, 3D, DVD. */
export async function readFormats(slugs: string[], reader: DbOrTx = db()): Promise<Record<string, FormatOption[]>> {
  if (slugs.length === 0) return {};
  const rows = await reader
    .select({ slug: titles.slug, discId: discs.id, format: discs.format, inStock: sql<boolean>`exists (select 1 from ${discCopies} where ${discCopies.discId} = ${discs.id} and ${discCopies.status} = 'available')` })
    .from(discs)
    .innerJoin(titles, eq(discs.titleId, titles.id))
    .where(and(inArray(titles.slug, [...new Set(slugs)]), eq(titles.hidden, false)));
  const formats: Record<string, FormatOption[]> = {};
  for (const { slug, ...option } of rows.sort((a, b) => FORMATS.indexOf(a.format) - FORMATS.indexOf(b.format))) (formats[slug] ??= []).push(option);
  return formats;
}

/** The disc of a title in one format. */
export async function findDisc(slug: string, format: string, reader: DbOrTx = db()): Promise<string | null> {
  if (cleanText(slug) !== slug || cleanText(format) !== format) return null;
  const [row] = await reader
    .select({ id: discs.id })
    .from(discs)
    .innerJoin(titles, eq(discs.titleId, titles.id))
    .where(sql`${titles.slug} = ${slug} and ${discs.format}::text = ${format} and not ${titles.hidden}`)
    .limit(1);
  return row?.id ?? null;
}

