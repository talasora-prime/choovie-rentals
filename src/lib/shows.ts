import { CATALOG_ONLY_FORMATS } from "./catalog";
import { normalizeSort, parseYearRange, type SortId } from "./coming-soon";

export const SHOWS_PAGE_SIZE = 8;
export const SHOWS_YEAR_MIN = 1930;
export const SHOWS_YEAR_MAX = 2026;
export const SHOWS_DEFAULT_YEAR = `${SHOWS_YEAR_MIN}-${SHOWS_YEAR_MAX}`;

export const SHOW_FORMATS = ["4K UHD", "Blu-Ray", "Blu-Ray + Blu-Ray 3D", "DVD", ...CATALOG_ONLY_FORMATS] as const;
export const SHOW_RATINGS = ["TV-14", "TV-MA", "TV-PG", "TV-G", "TV-Y7"] as const;

export type ShowsQuery = {
  s: string;
  format: string;
  rating: string;
  year: string;
  page: number;
  orderby: SortId;
};

type RawQuery = {
  s?: string | string[];
  format?: string | string[];
  rating?: string | string[];
  year?: string | string[];
  page?: string | string[];
  orderby?: string | string[];
};

function first(value: string | string[] | undefined) {
  return Array.isArray(value) ? (value[0] ?? "") : (value ?? "");
}

export function isShowsDefaultYear(value: string | undefined) {
  const range = parseYearRange(value);
  return !value?.trim() || (range?.from === SHOWS_YEAR_MIN && range.to === SHOWS_YEAR_MAX);
}

/** The year sent to search. An empty value is the reference range, 1930–2026. */
export function showsSearchYear(value: string) {
  return isShowsDefaultYear(value) ? SHOWS_DEFAULT_YEAR : value.trim();
}

export function parseShowsQuery(raw: RawQuery): ShowsQuery {
  const parsedPage = Number(first(raw.page));
  const year = first(raw.year).trim();
  return {
    s: first(raw.s).trim(),
    format: first(raw.format).trim(),
    rating: first(raw.rating).trim(),
    year: isShowsDefaultYear(year) ? "" : year,
    page: Number.isInteger(parsedPage) && parsedPage > 0 ? parsedPage : 1,
    orderby: normalizeSort(first(raw.orderby)),
  };
}

export function showsPath(query: ShowsQuery, patch: Partial<ShowsQuery> = {}) {
  const next = { ...query, ...patch };
  const params = new URLSearchParams();
  if (next.s) params.set("s", next.s);
  if (next.format) params.set("format", next.format);
  if (next.rating) params.set("rating", next.rating);
  if (next.year && !isShowsDefaultYear(next.year)) params.set("year", next.year);
  if (next.orderby !== "newest") params.set("orderby", next.orderby);
  if (next.page > 1) params.set("page", String(next.page));
  const qs = params.toString();
  return qs ? `/product-type/tv-shows?${qs}` : "/product-type/tv-shows";
}
