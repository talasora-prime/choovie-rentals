import { and, arrayOverlaps, asc, count, desc, eq, exists, gte, ilike, inArray, isNotNull, lt, ne, or, sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { discCopies, discs, titles } from "@/db/schema";
import { FORMATS, FORMAT_LABEL, type CatalogFacets, type CatalogPage, type CatalogQuery, type DiscOption, type TitleCard, type TitleDetail } from "./types";

type TitleRow = typeof titles.$inferSelect;

/** What a visitor may see: not hidden, and with a real poster. */
const visible = () => and(eq(titles.hidden, false), isNotNull(titles.posterKey))!;

function discLabel(row: TitleRow): string | null {
  if (row.kind !== "show" || row.seasonNumber === null) return null;
  return row.discNumber === null ? `Season ${row.seasonNumber}` : `Season ${row.seasonNumber}, disc ${row.discNumber}`;
}

function toCard(row: TitleRow, options: DiscOption[]): TitleCard {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    kind: row.kind,
    year: row.year,
    rating: row.rating,
    runtimeMinutes: row.runtimeMinutes,
    posterKey: row.posterKey ?? "",
    posterColor: row.posterColor ?? "#17171b",
    comingSoon: row.comingSoon,
    releaseDate: row.releaseDate ? row.releaseDate.toISOString().slice(0, 10) : null,
    discLabel: discLabel(row),
    discs: options,
    synopsis: row.synopsis,
  };
}

/** Formats with live stock, in the order 4K, Blu-ray, 3D, DVD. */
export async function discOptions(titleIds: string[]): Promise<Map<string, DiscOption[]>> {
  const found = new Map<string, DiscOption[]>();
  if (titleIds.length === 0) return found;
  const rows = await db()
    .select({
      titleId: discs.titleId,
      discId: discs.id,
      format: discs.format,
      features: discs.features,
      available: sql<number>`count(${discCopies.id}) filter (where ${discCopies.status} = 'available')`.mapWith(Number),
    })
    .from(discs)
    .leftJoin(discCopies, eq(discCopies.discId, discs.id))
    .where(inArray(discs.titleId, titleIds))
    .groupBy(discs.id);
  for (const { titleId, ...option } of rows) found.set(titleId, [...(found.get(titleId) ?? []), option]);
  for (const list of found.values()) list.sort((a, b) => FORMATS.indexOf(a.format) - FORMATS.indexOf(b.format));
  return found;
}

async function toCards(rows: TitleRow[]): Promise<TitleCard[]> {
  const options = await discOptions(rows.map((row) => row.id));
  return rows.map((row) => toCard(row, options.get(row.id) ?? []));
}

function filters(query: CatalogQuery, skip?: keyof CatalogFacets): SQL {
  const parts: (SQL | undefined)[] = [visible()];
  if (query.section === "coming-soon") parts.push(eq(titles.comingSoon, true));
  else if (query.section !== "all") parts.push(eq(titles.comingSoon, false), eq(titles.kind, query.section === "shows" ? "show" : "movie"));
  if (query.q.trim()) parts.push(ilike(titles.name, `%${query.q.trim().replace(/[\\%_]/g, "\\$&")}%`));
  const disc = (condition: SQL) => exists(db().select({ one: sql`1` }).from(discs).where(and(eq(discs.titleId, titles.id), condition)));
  if (query.formats.length && skip !== "formats") parts.push(disc(inArray(discs.format, query.formats)));
  if (query.features.length && skip !== "features") parts.push(disc(arrayOverlaps(discs.features, query.features)));
  if (query.genres.length && skip !== "genres") parts.push(arrayOverlaps(titles.genres, query.genres));
  if (query.ratings.length && skip !== "ratings") parts.push(inArray(titles.rating, query.ratings));
  if (query.labels.length && skip !== "labels") parts.push(inArray(titles.label, query.labels));
  if (query.decades.length && skip !== "decades") {
    parts.push(or(...query.decades.map((decade) => and(gte(titles.year, decade), lt(titles.year, decade + 10)))));
  }
  if (query.availableOnly) {
    parts.push(
      exists(
        db()
          .select({ one: sql`1` })
          .from(discs)
          .innerJoin(discCopies, eq(discCopies.discId, discs.id))
          .where(and(eq(discs.titleId, titles.id), eq(discCopies.status, "available"))),
      ),
    );
  }
  return and(...parts)!;
}

const ORDER: Record<CatalogQuery["sort"], SQL[]> = {
  newest: [desc(titles.addedAt), asc(titles.sortName)],
  oldest: [asc(titles.addedAt), asc(titles.sortName)],
  name: [asc(titles.sortName), asc(titles.seasonNumber), asc(titles.discNumber)],
  "year-new": [sql`${titles.year} desc nulls last`, asc(titles.sortName)],
  "year-old": [sql`${titles.year} asc nulls last`, asc(titles.sortName)],
  release: [sql`${titles.releaseDate} asc nulls last`, asc(titles.sortName)],
};

/** Counts per filter value. Each group ignores its own choice, so a visitor can widen it. */
async function readFacets(query: CatalogQuery): Promise<CatalogFacets> {
  const n = sql<number>`count(distinct ${titles.id})`.mapWith(Number);
  const list = async (value: SQL<string | null>, skip: keyof CatalogFacets, withDiscs = false) => {
    const base = db().select({ value, count: n }).from(titles).$dynamic();
    const rows = await (withDiscs ? base.innerJoin(discs, eq(discs.titleId, titles.id)) : base).where(filters(query, skip)).groupBy(sql`1`).orderBy(desc(n), sql`1`);
    return rows.flatMap((row) => (row.value ? [{ value: String(row.value), label: String(row.value), count: row.count }] : []));
  };
  const [formats, features, genres, ratings, labels, decades] = await Promise.all([
    list(sql`${discs.format}::text`, "formats", true),
    list(sql`unnest(${discs.features})`, "features", true),
    list(sql`unnest(${titles.genres})`, "genres"),
    list(sql`${titles.rating}`, "ratings"),
    list(sql`${titles.label}`, "labels"),
    list(sql`(${titles.year} / 10 * 10)::text`, "decades"),
  ]);
  return {
    formats: FORMATS.flatMap((format) => formats.filter((item) => item.value === format).map((item) => ({ ...item, label: FORMAT_LABEL[format] }))),
    features,
    genres,
    ratings,
    labels,
    decades: decades.sort((a, b) => Number(b.value) - Number(a.value)).map((item) => ({ ...item, label: `${item.value}s` })),
  };
}

export async function listTitles(query: CatalogQuery): Promise<CatalogPage> {
  const where = filters(query);
  const size = Math.min(96, Math.max(1, query.pageSize));
  const [[{ total }], facets] = await Promise.all([db().select({ total: count() }).from(titles).where(where), readFacets(query)]);
  const pageCount = Math.max(1, Math.ceil(total / size));
  const page = Math.min(pageCount, Math.max(1, query.page));
  const rows = await db().select().from(titles).where(where).orderBy(...ORDER[query.sort]).limit(size).offset((page - 1) * size);
  return { items: await toCards(rows), total, page, pageCount, facets };
}

/** One title for its own page. Null when it does not exist or may not be shown. */
export async function getTitle(slug: string): Promise<TitleDetail | null> {
  const [row] = await db().select().from(titles).where(and(eq(titles.slug, slug), visible())).limit(1);
  if (!row) return null;
  const siblings = row.seriesSlug
    ? await db()
        .select()
        .from(titles)
        .where(and(eq(titles.seriesSlug, row.seriesSlug), ne(titles.id, row.id), visible()))
        .orderBy(asc(titles.seasonNumber), asc(titles.discNumber))
    : [];
  const [card, ...others] = await toCards([row, ...siblings]);
  return {
    ...card!,
    tagline: row.tagline,
    genres: row.genres,
    director: row.director,
    cast: row.cast,
    label: row.label,
    trailerUrl: row.trailerUrl,
    reviewsUrl: row.reviewsUrl,
    backdropKey: row.backdropKey,
    episodes: row.episodes,
    siblings: others,
  };
}

/** Titles that share the most genres, then the closest year. */
export async function relatedTitles(slug: string, limit = 12): Promise<TitleCard[]> {
  const [row] = await db().select().from(titles).where(and(eq(titles.slug, slug), visible())).limit(1);
  if (!row) return [];
  const shared = sql`(select count(*) from unnest(${titles.genres}) g where g = any(${sql.param(row.genres, titles.genres)}))`;
  const rows = await db()
    .select()
    .from(titles)
    .where(
      and(
        visible(),
        ne(titles.id, row.id),
        eq(titles.kind, row.kind),
        eq(titles.comingSoon, false),
        row.seriesSlug ? or(sql`${titles.seriesSlug} is null`, and(ne(titles.seriesSlug, row.seriesSlug), eq(titles.discNumber, 1))) : undefined,
      ),
    )
    .orderBy(desc(shared), sql`abs(coalesce(${titles.year}, 0) - ${row.year ?? 0})`, desc(titles.popularity), asc(titles.sortName))
    .limit(limit);
  return toCards(rows);
}

/** A row of posters for the home page and other shelves. */
export async function shelf(options: { section: CatalogQuery["section"]; sort?: CatalogQuery["sort"] | "popular"; genre?: string; limit?: number }): Promise<TitleCard[]> {
  const base: CatalogQuery = {
    section: options.section, q: "", formats: [], features: [], genres: options.genre ? [options.genre] : [], ratings: [], labels: [], decades: [],
    availableOnly: false, sort: "newest", page: 1, pageSize: 1,
  };
  const order = options.sort === "popular" ? [desc(titles.popularity), asc(titles.sortName)] : ORDER[options.sort ?? "newest"];
  // One disc per show, so a season does not fill the whole shelf.
  const once = or(sql`${titles.seriesSlug} is null`, sql`${titles.discNumber} is null`, eq(titles.discNumber, 1));
  const rows = await db().select().from(titles).where(and(filters(base), once)).orderBy(...order).limit(options.limit ?? 12);
  return toCards(rows);
}

/** Live suggestions while someone types. */
export async function suggest(q: string, limit = 8): Promise<TitleCard[]> {
  if (!q.trim()) return [];
  const page = await listTitles({
    section: "all", q, formats: [], features: [], genres: [], ratings: [], labels: [], decades: [], availableOnly: false, sort: "name", page: 1, pageSize: limit,
  });
  return page.items;
}
