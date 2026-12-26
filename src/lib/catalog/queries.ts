import { and, arrayOverlaps, asc, count, desc, eq, exists, gte, ilike, inArray, isNotNull, lt, ne, or, sql, type SQL } from "drizzle-orm";
import type { PgColumn } from "drizzle-orm/pg-core";
import { db } from "@/db";
import { discCopies, discs, titles } from "@/db/schema";
import { remember } from "./cache";
import { comingSoonNow, isComingSoon, isOut, releaseDay } from "./release";
import { FORMATS, FORMAT_LABEL, type CatalogFacets, type CatalogPage, type CatalogQuery, type DiscOption, type SearchHit, type TitleCard, type TitleDetail } from "./types";
import { matchingSlugs } from "./typesense";

/**
 * What every visitor sees the same is read once. This process empties the memory after each change (clearCatalogCache); the time is for
 * changes made elsewhere, such as an import. Stock on lists and title pages is never kept: toCards reads it for every page.
 */
const SHARED_SECONDS = 30;
const FACTS_SECONDS = 120;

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
    comingSoon: isComingSoon(row),
    releaseDate: releaseDay(row.releaseDate),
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

const NOTHING_CHOSEN: CatalogQuery = {
  section: "all", q: "", formats: [], features: [], genres: [], ratings: [], labels: [], decades: [], availableOnly: false, sort: "newest", page: 1, pageSize: 1,
};

/** What the search words found: slugs from Typesense, best first, or null when Postgres has to look itself. */
type Found = string[] | null;
const findWords = (q: string): Promise<Found> => (q.trim() ? matchingSlugs(q.trim()) : Promise.resolve(null));
const slugList = (slugs: string[]) => sql`${sql.param(slugs, titles.genres)}::text[]`;
const like = (text: string) => `%${text.replace(/[\\%_]/g, "\\$&")}%`;

/** The simple search: every word must be in the name, a person or the label. No typos. */
function wordsInPostgres(q: string): SQL {
  const haystack = sql`concat_ws(' ', ${titles.name}, ${titles.director}, array_to_string(${titles.cast}, ' '), ${titles.label})`;
  return and(...q.trim().split(/\s+/).slice(0, 10).map((word) => ilike(haystack, like(word))))!;
}

function filters(query: CatalogQuery, found: Found): SQL {
  const parts: (SQL | undefined)[] = [visible()];
  if (query.section === "coming-soon") parts.push(comingSoonNow());
  else if (query.section !== "all") parts.push(isOut(), eq(titles.kind, query.section === "shows" ? "show" : "movie"));
  if (query.q.trim()) parts.push(found ? sql`${titles.slug} = any(${slugList(found)})` : wordsInPostgres(query.q));
  const disc = (condition: SQL) => exists(db().select({ one: sql`1` }).from(discs).where(and(eq(discs.titleId, titles.id), condition)));
  if (query.formats.length) parts.push(disc(inArray(discs.format, query.formats)));
  if (query.features.length) parts.push(disc(arrayOverlaps(discs.features, query.features)));
  if (query.genres.length) parts.push(arrayOverlaps(titles.genres, query.genres));
  if (query.ratings.length) parts.push(inArray(titles.rating, query.ratings));
  if (query.labels.length) parts.push(inArray(titles.label, query.labels));
  if (query.decades.length) {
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

/** What a disc belongs to: its show, or itself when it is a film. */
const series = sql`case when ${titles.kind} = 'show' then coalesce(${titles.seriesSlug}, ${titles.slug}) else ${titles.slug} end`;
/**
 * The discs of one season share this value, so nothing can come between them. Without it "oldest" would even turn them round,
 * because each disc has its own time.
 */
const season = (choose: "min" | "max", column: PgColumn) =>
  sql`${sql.raw(choose)}(${column}) over (partition by ${series}, ${titles.seasonNumber})`;
/** Ends every sort. The slug is unique, so two pages never show the same title or leave one out. */
const byName = [asc(season("min", titles.sortName)), asc(titles.seriesSlug), asc(titles.seasonNumber), asc(titles.discNumber), asc(titles.year), asc(titles.slug)];
const ORDER: Record<Exclude<CatalogQuery["sort"], "match">, SQL[]> = {
  newest: [desc(season("max", titles.addedAt)), ...byName],
  oldest: [asc(season("max", titles.addedAt)), ...byName],
  name: byName,
  "year-new": [sql`${season("max", titles.year)} desc nulls last`, ...byName],
  "year-old": [sql`${season("max", titles.year)} asc nulls last`, ...byName],
  release: [sql`${season("max", titles.releaseDate)} asc nulls last`, ...byName],
};

function order(query: CatalogQuery): SQL[] {
  if (query.sort !== "match") return ORDER[query.sort];
  if (!query.q.trim()) return ORDER.newest;
  const q = query.q.trim();
  return [desc(ilike(titles.name, like(q).slice(1))), desc(ilike(titles.name, like(q))), desc(season("max", titles.popularity)), ...byName];
}

type FacetName = keyof CatalogFacets;
type FacetRow = Record<FacetName, string[]> & { slug: string; kind: TitleRow["kind"]; comingSoon: boolean; inStock: boolean };
const FACETS: FacetName[] = ["formats", "features", "genres", "ratings", "labels", "decades"];

/** What the filter counts need to know about every title. One light read serves all lists and searches for half a minute. */
const facetRows = () =>
  remember("facet-rows", SHARED_SECONDS, async (): Promise<FacetRow[]> => {
    // Each list comes as one JSON value: a few thousand separate rows take three times as long to travel and unpack.
    type TitlePart = [id: string, slug: string, kind: TitleRow["kind"], comingSoon: boolean, genres: string[], rating: string | null, label: string | null, year: number | null];
    type DiscPart = [titleId: string, format: string, features: string[], inStock: boolean];
    const inStock = sql`${discs.id} in (select ${discCopies.discId} from ${discCopies} where ${discCopies.status} = 'available')`;
    const titleParts = sql<TitlePart[] | null>`json_agg(json_build_array(${titles.id}, ${titles.slug}, ${titles.kind}, ${comingSoonNow()}, ${titles.genres}, ${titles.rating}, ${titles.label}, ${titles.year}))`;
    const discParts = sql<DiscPart[] | null>`json_agg(json_build_array(${discs.titleId}, ${discs.format}, ${discs.features}, ${inStock}))`;
    const [[rows], [options]] = await Promise.all([db().select({ all: titleParts }).from(titles).where(visible()), db().select({ all: discParts }).from(discs)]);
    const byTitle = new Map<string, { formats: string[]; features: string[]; inStock: boolean }>();
    for (const [titleId, format, features, available] of options?.all ?? []) {
      const entry = byTitle.get(titleId) ?? { formats: [], features: [], inStock: false };
      entry.formats.push(format);
      for (const feature of features) if (!entry.features.includes(feature)) entry.features.push(feature);
      entry.inStock ||= available;
      byTitle.set(titleId, entry);
    }
    return (rows?.all ?? []).map(([id, slug, kind, comingSoon, genres, rating, label, year]) => ({
      slug,
      kind,
      comingSoon,
      genres,
      ...(byTitle.get(id) ?? { formats: [], features: [], inStock: false }),
      ratings: rating ? [rating] : [],
      labels: label ? [label] : [],
      decades: year === null ? [] : [String(Math.floor(year / 10) * 10)],
    }));
  });

/** Counts per filter value. Each group ignores its own choice, so a visitor can widen it. */
function countFacets(rows: FacetRow[], query: CatalogQuery): CatalogFacets {
  const chosen = Object.fromEntries(FACETS.map((name) => [name, new Set(query[name].map(String))])) as Record<FacetName, Set<string>>;
  const counts = Object.fromEntries(FACETS.map((name) => [name, new Map<string, number>()])) as Record<FacetName, Map<string, number>>;
  for (const row of rows) {
    const misses = FACETS.filter((name) => chosen[name].size > 0 && !row[name].some((value) => chosen[name].has(value)));
    if (misses.length > 1) continue;
    for (const name of misses.length ? misses : FACETS) for (const value of row[name]) counts[name].set(value, (counts[name].get(value) ?? 0) + 1);
  }
  const list = (name: FacetName) =>
    [...counts[name]].map(([value, count]) => ({ value, label: value, count })).sort((a, b) => b.count - a.count || a.value.localeCompare(b.value));
  const formats = list("formats");
  return {
    formats: FORMATS.flatMap((format) => formats.filter((item) => item.value === format).map((item) => ({ ...item, label: FORMAT_LABEL[format] }))),
    features: list("features"),
    genres: list("genres"),
    ratings: list("ratings"),
    labels: list("labels"),
    decades: list("decades").sort((a, b) => Number(b.value) - Number(a.value)).map((item) => ({ ...item, label: `${item.value}s` })),
  };
}

async function facetsFor(query: CatalogQuery, found: Found, all: FacetRow[]): Promise<CatalogFacets> {
  const words = query.q.trim();
  const hits = words ? new Set(found ?? (await db().select({ slug: titles.slug }).from(titles).where(wordsInPostgres(words))).map((row) => row.slug)) : null;
  const inSection = (row: FacetRow) =>
    query.section === "all" || (query.section === "coming-soon" ? row.comingSoon : !row.comingSoon && row.kind === (query.section === "shows" ? "show" : "movie"));
  const rows = all.filter((row) => inSection(row) && (!hits || hits.has(row.slug)) && (!query.availableOnly || row.inStock));
  return countFacets(rows, query);
}

const LONGEST_SEASON = 20;
const seasonOf = (row?: TitleRow) => (row?.seriesSlug ? `${row.seriesSlug}|${row.seasonNumber}` : null);

/** Rows of one page. A season that a page break would cut stands complete on the page where it starts. */
async function wholeSeasons(where: SQL, by: SQL[], start: number, size: number): Promise<TitleRow[]> {
  const before = start ? 1 : 0;
  const read = await db().select().from(titles).where(where).orderBy(...by).limit(before + size + LONGEST_SEASON).offset(start - before);
  const startsNew = (row: TitleRow, index: number) => seasonOf(row) === null || seasonOf(row) !== seasonOf(read[index - 1]);
  const from = before ? read.findIndex((row, index) => index >= before && startsNew(row, index)) : 0;
  const to = read.findIndex((row, index) => index >= before + size && startsNew(row, index));
  return from < 0 ? [] : read.slice(from, to < 0 ? undefined : to);
}

/** A title in the order of a search: what it is, and which disc of which season. */
type Place = [slug: string, season: string, disc: number | null];

/** Typesense's order, with the discs of a season side by side, 1, 2, 3, at the place of the best of them. */
export function keepSeasons(found: string[], places: Place[]): string[] {
  const place = new Map(places.map(([slug, season, disc]) => [slug, { season, disc: disc ?? 0 }]));
  const disc = (slug: string) => place.get(slug)!.disc;
  return [...Map.groupBy(found.filter((slug) => place.has(slug)), (slug) => place.get(slug)!.season).values()].flatMap((group) => group.sort((a, b) => disc(a) - disc(b) || (a < b ? -1 : 1)));
}

/** One page of rows and how many there are. Typesense's ranking is applied here: Postgres would compare every hit with every row. */
async function readPage(query: CatalogQuery, found: Found, where: SQL, size: number): Promise<{ rows: TitleRow[]; total: number; page: number; pageCount: number }> {
  const ranked = query.sort === "match" && found !== null;
  const places = sql<Place[] | null>`json_agg(json_build_array(${titles.slug}, concat(${series}, '/', ${titles.seasonNumber}), ${titles.discNumber}))`;
  const fitting = ranked ? keepSeasons(found, (await db().select({ all: places }).from(titles).where(where))[0]?.all ?? []) : null;
  const total = fitting ? fitting.length : (await db().select({ total: count() }).from(titles).where(where))[0]!.total;
  const pageCount = Math.max(1, Math.ceil(total / size));
  const page = Math.min(pageCount, Math.max(1, query.page));
  const start = (page - 1) * size;
  if (!fitting) return { rows: await wholeSeasons(where, order(query), start, size), total, page, pageCount };
  const slugs = fitting.slice(start, start + size);
  const rows = slugs.length ? await db().select().from(titles).where(inArray(titles.slug, slugs)) : [];
  return { rows: rows.sort((a, b) => slugs.indexOf(a.slug) - slugs.indexOf(b.slug)), total, page, pageCount };
}

/** Lists that depend on typed words or on stock are read each time; the others are the same for everyone. */
function pageRows(query: CatalogQuery, found: Found, size: number) {
  const read = () => readPage(query, found, filters(query, found), size);
  return query.q.trim() || query.availableOnly ? read() : remember(`page:${JSON.stringify([query, size])}`, FACTS_SECONDS, read);
}

export async function listTitles(query: CatalogQuery): Promise<CatalogPage> {
  // Asked first, so it runs while Typesense looks for the words.
  const [found, all] = await Promise.all([findWords(query.q), facetRows()]);
  const size = Math.min(96, Math.max(1, query.pageSize));
  const [{ rows, ...counts }, facets] = await Promise.all([pageRows(query, found, size), facetsFor(query, found, all)]);
  return { items: await toCards(rows), ...counts, facets };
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
        .orderBy(asc(titles.seasonNumber), asc(titles.discNumber), asc(titles.slug))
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
  return toCards(await remember(`related:${JSON.stringify([slug, limit])}`, FACTS_SECONDS, () => relatedRows(slug, limit)));
}

async function relatedRows(slug: string, limit: number): Promise<TitleRow[]> {
  const [row] = await db().select().from(titles).where(and(eq(titles.slug, slug), visible())).limit(1);
  if (!row) return [];
  const shared = sql`(select count(*) from unnest(${titles.genres}) g where g = any(${sql.param(row.genres, titles.genres)}))`;
  return db()
    .select()
    .from(titles)
    .where(
      and(
        visible(),
        ne(titles.id, row.id),
        eq(titles.kind, row.kind),
        isOut(),
        row.seriesSlug ? or(sql`${titles.seriesSlug} is null`, and(ne(titles.seriesSlug, row.seriesSlug), eq(titles.discNumber, 1))) : undefined,
      ),
    )
    .orderBy(desc(shared), sql`abs(coalesce(${titles.year}, 0) - ${row.year ?? 0})`, desc(titles.popularity), ...byName)
    .limit(limit);
}

/** One disc per season, so a show does not fill a whole shelf or the suggestions. */
const firstDisc = () => or(sql`${titles.discNumber} is null`, eq(titles.discNumber, 1))!;

type ShelfOptions = { section: CatalogQuery["section"]; sort?: CatalogQuery["sort"] | "popular"; genre?: string; limit?: number };

/** A row of posters for the home page and other shelves. Kept for half a minute. */
export function shelf({ section, sort = "newest", genre, limit = 12 }: ShelfOptions): Promise<TitleCard[]> {
  return remember(`shelf:${JSON.stringify([section, sort, genre, limit])}`, SHARED_SECONDS, async () => {
    const query: CatalogQuery = { ...NOTHING_CHOSEN, section, genres: genre ? [genre] : [], sort: sort === "popular" ? "newest" : sort };
    const by = sort === "popular" ? [desc(season("max", titles.popularity)), ...byName] : order(query);
    return toCards(await db().select().from(titles).where(and(filters(query, null), firstDisc())).orderBy(...by).limit(limit));
  });
}

/** How many discs each season of these shows has, by "series|season". */
async function discsPerSeason(rows: TitleRow[]): Promise<Map<string, number>> {
  const series = [...new Set(rows.flatMap((row) => row.seriesSlug ?? []))];
  if (!series.length) return new Map();
  const counts = await db()
    .select({ series: titles.seriesSlug, season: titles.seasonNumber, discs: count() })
    .from(titles)
    .where(and(inArray(titles.seriesSlug, series), visible()))
    .groupBy(titles.seriesSlug, titles.seasonNumber);
  return new Map(counts.map((row) => [`${row.series}|${row.season}`, row.discs]));
}

/** Live suggestions while someone types: the best titles, a season as one, and how many there are. */
export async function searchTitles(q: string, limit = 8): Promise<{ items: SearchHit[]; total: number }> {
  if (!q.trim()) return { items: [], total: 0 };
  const query: CatalogQuery = { ...NOTHING_CHOSEN, q, sort: "match" };
  const found = await findWords(q);
  const { rows, total } = await readPage(query, found, and(filters(query, found), firstDisc())!, limit);
  const [cards, seasons] = await Promise.all([toCards(rows), discsPerSeason(rows)]);
  return { items: cards.map((card, index) => ({ ...card, seasonDiscs: seasons.get(`${rows[index]!.seriesSlug}|${rows[index]!.seasonNumber}`) ?? 1 })), total };
}

export const suggest = async (q: string, limit = 8): Promise<TitleCard[]> => (await searchTitles(q, limit)).items;
