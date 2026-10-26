import { listedFormats, type Title } from "./catalog";

export type Audience = "all" | "movies" | "coming-soon" | "shows" | "catalog";

export const COMING_SOON_PAGE_SIZE = 8;
export const YEAR_MIN = 1908;
export const YEAR_MAX = 2026;
export const DEFAULT_YEAR = `${YEAR_MIN}-${YEAR_MAX}`;

export const SORTS = [
  { id: "name", label: "Name A-Z" },
  { id: "newest", label: "Newest - oldest" },
  { id: "release-year-asc", label: "Release Year ASC" },
  { id: "release-year-desc", label: "Release Year DESC" },
  { id: "release-date-asc", label: "Release Date ASC" },
  { id: "release-date-desc", label: "Release Date DESC" },
] as const;

export type SortId = (typeof SORTS)[number]["id"];

export const FORMAT_OPTIONS = ["4K UHD", "Blu-Ray"] as const;
export const RATING_OPTIONS = ["G", "PG", "PG-13", "R", "NR"] as const;
/** First five match the open genre group. The rest sit behind See more. */
export const GENRE_OPTIONS = [
  "Action",
  "Adventure",
  "Animation",
  "Comedy",
  "Crime",
  "Drama",
  "Family",
  "Fantasy",
  "History",
  "Horror",
  "Romance",
  "Thriller",
  "Western",
] as const;
export const GENRE_PREVIEW = 5;

export type TitleSearchOptions = {
  formats?: string[];
  genres?: string[];
  ratings?: string[];
  year?: string;
  orderby?: string;
  page?: number;
  pageSize?: number;
};

export type ComingSoonQuery = {
  s: string;
  formats: string[];
  genres: string[];
  ratings: string[];
  year: string;
  view: "grid" | "list";
  page: number;
  orderby: SortId;
};

type RawQuery = {
  s?: string | string[];
  format?: string | string[];
  genre?: string | string[];
  rating?: string | string[];
  year?: string | string[];
  view?: string | string[];
  page?: string | string[];
  orderby?: string | string[];
};

function first(value: string | string[] | undefined) {
  return Array.isArray(value) ? (value[0] ?? "") : (value ?? "");
}

function many(value: string | string[] | undefined) {
  const source = Array.isArray(value) ? value : value ? [value] : [];
  return source.flatMap((item) => item.split(",")).map((item) => item.trim()).filter(Boolean);
}

export function normalizeSort(value: string | undefined): SortId {
  return SORTS.some((sort) => sort.id === value) ? (value as SortId) : "newest";
}

export function sortLabel(orderby: string | undefined) {
  const id = normalizeSort(orderby);
  return SORTS.find((sort) => sort.id === id)?.label ?? "Newest - oldest";
}

/** A real `YYYY-MM-DD` calendar date. Impossible days such as February 31 are not dates. */
export function calendarReleaseDate(value: string | null | undefined): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value ?? "");
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const utc = new Date(Date.UTC(year, month - 1, day));
  if (utc.getUTCFullYear() !== year || utc.getUTCMonth() !== month - 1 || utc.getUTCDate() !== day) return null;
  return match[0];
}

/** `YYYYMMDD` for a real calendar date, used so undated and impossible dates stay out of the sort key. */
export function releaseOrdinal(value: string | null | undefined): number | null {
  const iso = calendarReleaseDate(value);
  return iso ? Number(iso.replaceAll("-", "")) : null;
}

/** `YYYY-MM-DD` to `MM/DD/YYYY` from the calendar date, with no timezone shift. */
export function formatReleaseDate(value: string | null | undefined) {
  const iso = calendarReleaseDate(value);
  return iso ? `${iso.slice(5, 7)}/${iso.slice(8, 10)}/${iso.slice(0, 4)}` : null;
}

export function releaseDateCopy(value: string | null | undefined, layout: "grid" | "list") {
  const formatted = formatReleaseDate(value);
  if (formatted) return `Release date: ${formatted}`;
  return layout === "list" ? "Release date not listed" : null;
}

export function parseYearRange(value: string | undefined) {
  if (!value?.trim()) return null;
  const range = /^(\d{4})\s*[-–]\s*(\d{4})$/.exec(value.trim());
  if (range) return { from: Number(range[1]), to: Number(range[2]) };
  const one = /^(\d{4})$/.exec(value.trim());
  if (one) return { from: Number(one[1]), to: Number(one[1]) };
  return null;
}

export function isDefaultYear(value: string | undefined) {
  const range = parseYearRange(value);
  return !value?.trim() || (range?.from === YEAR_MIN && range.to === YEAR_MAX);
}

/** `all` keeps every year. `none` is an unusable range, including text that is not a year. */
export function yearFilter(value: string | undefined): "all" | "none" | { from: number; to: number } {
  if (isDefaultYear(value)) return "all";
  const range = parseYearRange(value);
  if (!range || range.from > range.to) return "none";
  return range;
}

export function matchesAudience(title: Title, audience: Audience = "all") {
  if (audience === "movies") return title.kind !== "show" && title.comingSoon !== true;
  if (audience === "shows") return title.kind === "show" && title.comingSoon !== true;
  if (audience === "catalog") return title.comingSoon !== true;
  if (audience === "coming-soon") return title.comingSoon === true;
  return true;
}

function bySlug(a: Title, b: Title) {
  return a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0;
}

function listedDate(title: Title) {
  return calendarReleaseDate(title.releaseDate);
}

/** Undated titles stay last for both release-date directions. Ties break on slug. */
export function compareTitles(orderby: string | undefined) {
  const sort = normalizeSort(orderby);
  return (a: Title, b: Title) => {
    if (sort === "name") return a.name.localeCompare(b.name, "en", { sensitivity: "base" }) || bySlug(a, b);
    if (sort === "release-year-asc") return a.year - b.year || bySlug(a, b);
    if (sort === "release-date-asc" || sort === "release-date-desc") {
      const aDate = listedDate(a);
      const bDate = listedDate(b);
      if (aDate && bDate && aDate !== bDate) {
        return sort === "release-date-asc" ? (aDate < bDate ? -1 : 1) : aDate > bDate ? -1 : 1;
      }
      if (aDate && bDate) return bySlug(a, b);
      if (aDate) return -1;
      if (bDate) return 1;
      return bySlug(a, b);
    }
    return b.year - a.year || bySlug(a, b);
  };
}

export function selectTitles(
  source: readonly Title[],
  criteria: TitleSearchOptions & {
    query?: string;
    format?: string;
    audience?: Audience;
    limit?: number;
  } = {},
) {
  const formats = criteria.formats?.length ? criteria.formats : criteria.format ? [criteria.format] : [];
  const year = yearFilter(criteria.year);
  const q = criteria.query?.trim().toLowerCase() ?? "";
  const hits = source.filter((title) => {
    if (!matchesAudience(title, criteria.audience ?? "all")) return false;
    if (q && !title.name.toLowerCase().includes(q)) return false;
    if (formats.length && !formats.some((format) => listedFormats(title).includes(format))) return false;
    if (criteria.genres?.length && !criteria.genres.some((genre) => title.genres.includes(genre))) return false;
    if (criteria.ratings?.length && !criteria.ratings.includes(title.rating)) return false;
    if (year === "none") return false;
    if (year !== "all" && (title.year < year.from || title.year > year.to)) return false;
    return true;
  });
  if (criteria.orderby) hits.sort(compareTitles(criteria.orderby));
  const total = hits.length;
  if (criteria.pageSize && criteria.pageSize > 0) {
    const page = Number.isFinite(criteria.page) ? Math.max(1, Math.floor(criteria.page ?? 1)) : 1;
    const start = (page - 1) * criteria.pageSize;
    return { items: hits.slice(start, start + criteria.pageSize), total };
  }
  const size = Number.isFinite(criteria.limit) ? Math.min(250, Math.max(1, Math.floor(criteria.limit ?? 48))) : 48;
  return { items: hits.slice(0, size), total };
}

export function parseComingSoonQuery(raw: RawQuery): ComingSoonQuery {
  const parsedPage = Number(first(raw.page));
  const year = first(raw.year);
  return {
    s: first(raw.s).trim(),
    formats: many(raw.format),
    genres: many(raw.genre),
    ratings: many(raw.rating),
    year: isDefaultYear(year) ? "" : year.trim(),
    view: first(raw.view) === "list" ? "list" : "grid",
    page: Number.isInteger(parsedPage) && parsedPage > 0 ? parsedPage : 1,
    orderby: normalizeSort(first(raw.orderby)),
  };
}

/** The address the browser actually requested, including defaults the page will drop. */
export function requestedComingSoonPath(raw: RawQuery) {
  const params = new URLSearchParams();
  const append = (key: string, value: string | string[] | undefined) => {
    const values = Array.isArray(value) ? value : value == null || value === "" ? [] : [value];
    for (const item of values) {
      if (item !== "") params.append(key, item);
    }
  };
  append("s", raw.s);
  append("format", raw.format);
  append("genre", raw.genre);
  append("rating", raw.rating);
  append("year", raw.year);
  append("view", raw.view);
  append("orderby", raw.orderby);
  append("page", raw.page);
  const qs = params.toString();
  return qs ? `/product-type/coming-soon?${qs}` : "/product-type/coming-soon";
}

export function comingSoonPath(query: ComingSoonQuery, patch: Partial<ComingSoonQuery> = {}) {
  const next = { ...query, ...patch };
  const params = new URLSearchParams();
  if (next.s) params.set("s", next.s);
  for (const format of next.formats) params.append("format", format);
  for (const genre of next.genres) params.append("genre", genre);
  for (const rating of next.ratings) params.append("rating", rating);
  if (next.year && !isDefaultYear(next.year)) params.set("year", next.year);
  if (next.view === "list") params.set("view", "list");
  if (next.orderby !== "newest") params.set("orderby", next.orderby);
  if (next.page > 1) params.set("page", String(next.page));
  const qs = params.toString();
  return qs ? `/product-type/coming-soon?${qs}` : "/product-type/coming-soon";
}

export function clearFiltersHref(query: ComingSoonQuery) {
  return comingSoonPath(query, { s: "", formats: [], genres: [], ratings: [], year: "", page: 1 });
}

export function pageCount(total: number, pageSize = COMING_SOON_PAGE_SIZE) {
  return Math.max(1, Math.ceil(total / pageSize));
}

export function showingLabel(total: number, page: number, pageSize = COMING_SOON_PAGE_SIZE) {
  if (total === 0) return "No matching titles";
  const start = (page - 1) * pageSize + 1;
  if (start > total) return `Showing 0 of ${total} titles`;
  const end = Math.min(page * pageSize, total);
  return `Showing ${start}-${end} of ${total} titles`;
}

export function visiblePages(current: number, count: number): Array<number | "…"> {
  if (count <= 7) return Array.from({ length: count }, (_, index) => index + 1);
  const pages = [1, count, current - 1, current, current + 1].filter((page, index, all) => page >= 1 && page <= count && all.indexOf(page) === index);
  pages.sort((a, b) => a - b);
  const out: Array<number | "…"> = [];
  for (let index = 0; index < pages.length; index += 1) {
    if (index > 0 && pages[index] - pages[index - 1] > 1) out.push("…");
    out.push(pages[index]);
  }
  return out;
}

export function genreLabel(genres: string[]) {
  return genres.length ? genres.join(", ") : "All Genres";
}

export function formatLine(formats: readonly string[]) {
  return formats.map((format) => (format === "4K UHD" ? "4k UHD" : format)).join(", ");
}
