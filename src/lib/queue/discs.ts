import { eq, inArray, sql } from "drizzle-orm";
import { db, type DbOrTx } from "@/db";
import { discCopies, discs, titles } from "@/db/schema";
import { cleanText } from "@/lib/text";
import type { DiscFormat } from "@/lib/catalog/types";
import { shopDay } from "@/lib/clock";

/** ready: a copy is on the shelf. out: all copies are out. soon: not released yet. gone: no longer offered. */
export type DiscState = "ready" | "out" | "soon" | "gone";

/** One disc as the queue, cart and checkout show it. Safe to send to the browser. */
export type DiscView = {
  discId: string;
  slug: string;
  name: string;
  /** "Season 2, disc 1" for TV, else null. */
  discLabel: string | null;
  format: DiscFormat;
  posterKey: string | null;
  posterColor: string | null;
  state: DiscState;
  /** YYYY-MM-DD, only for discs that are not released yet. */
  releaseDay: string | null;
};

/** The name on an order, in an email and for screen readers: a TV disc needs its season and number. */
export function discName(disc: Pick<DiscView, "name" | "discLabel">): string {
  return disc.discLabel ? `${disc.name}, ${disc.discLabel}` : disc.name;
}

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
      const state: DiscState = row.hidden ? "gone" : row.comingSoon ? "soon" : row.available > 0 ? "ready" : "out";
      const view: DiscView = {
        discId: row.discId,
        slug: row.slug,
        name: row.name,
        discLabel: labelOf(row.kind, row.season, row.number),
        format: row.format,
        posterKey: row.posterKey,
        posterColor: row.posterColor,
        state,
        releaseDay: state === "soon" && row.releaseDate ? shopDay(noon(row.releaseDate)) : null,
      };
      return [row.discId, view];
    }),
  );
}

/** Release dates are stored as midnight UTC of the day. Noon keeps the same calendar day in Milwaukee. */
const noon = (date: Date) => new Date(date.getTime() + 12 * 3_600_000);

function labelOf(kind: string, season: number | null, number: number | null): string | null {
  if (kind !== "show" || season === null) return null;
  return number === null ? `Season ${season}` : `Season ${season}, disc ${number}`;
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

