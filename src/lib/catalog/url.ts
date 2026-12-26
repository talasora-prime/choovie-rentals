// The catalog state in the address bar. Every filter, sort, page and view is a plain query parameter.
import { cleanText } from "@/lib/text";
import { FORMATS, SORTS, type CatalogQuery, type CatalogSection, type CatalogSort, type DiscFormat } from "./types";

export type RawSearchParams = Record<string, string | string[] | undefined>;
export const PAGE_SIZE = 36;

export const FORMAT_SLUG: Record<DiscFormat, string> = { "4K UHD": "4k", "Blu-Ray": "blu-ray", "Blu-Ray + Blu-Ray 3D": "3d", DVD: "dvd" };

export const DEFAULT_SORT: Record<CatalogSection | "all", CatalogSort> = { movies: "newest", shows: "newest", "coming-soon": "release", all: "newest" };

/** Without a choice in the address: best match while searching, otherwise the section's own order. */
export function defaultSort(section: CatalogSection | "all", q: string): CatalogSort {
  return q.trim() ? "match" : DEFAULT_SORT[section];
}

function many(value: string | string[] | undefined): string[] {
  const list = (Array.isArray(value) ? value : value ? [value] : []).flatMap((item) => item.split(",")).map(cleanText).filter(Boolean);
  return [...new Set(list)].slice(0, 30).map((item) => item.slice(0, 60));
}
const one = (value: string | string[] | undefined) => cleanText(Array.isArray(value) ? value[0] : value);

/** ?s= search, format, sound, genre, rating, label, decade (comma lists), stock=1, orderby, page, view=list. */
export function parseCatalogQuery(section: CatalogSection | "all", params: RawSearchParams): CatalogQuery {
  const wanted = many(params.format).map((item) => item.toLowerCase());
  const q = one(params.s).slice(0, 100).trim();
  const sort = one(params.orderby) as CatalogSort;
  const known = SORTS.includes(sort) && (sort !== "match" || q !== "");
  return {
    section,
    q,
    formats: FORMATS.filter((format) => wanted.includes(FORMAT_SLUG[format]) || wanted.includes(format.toLowerCase())),
    features: many(params.sound),
    genres: many(params.genre),
    ratings: many(params.rating),
    labels: many(params.label),
    decades: many(params.decade).map((item) => Number.parseInt(item, 10)).filter((year) => year >= 1900 && year < 2100 && year % 10 === 0),
    availableOnly: one(params.stock) === "1",
    sort: known ? sort : defaultSort(section, q),
    page: Math.min(1000, Math.max(1, Number.parseInt(one(params.page), 10) || 1)),
    pageSize: PAGE_SIZE,
  };
}

/** The query string for a state, without defaults, always in the same order. "" when nothing is chosen. */
export function catalogSearch(query: CatalogQuery, view: "grid" | "list" = "grid"): string {
  const params = new URLSearchParams();
  const put = (key: string, values: (string | number)[]) => values.length && params.set(key, values.join(","));
  if (query.q) params.set("s", query.q);
  put("format", query.formats.map((format) => FORMAT_SLUG[format]));
  put("sound", query.features);
  put("genre", query.genres);
  put("rating", query.ratings);
  put("label", query.labels);
  put("decade", query.decades);
  if (query.availableOnly) params.set("stock", "1");
  if (query.sort !== defaultSort(query.section, query.q)) params.set("orderby", query.sort);
  if (query.page > 1) params.set("page", String(query.page));
  if (view === "list") params.set("view", "list");
  const text = params.toString().replaceAll("%2C", ",");
  return text ? `?${text}` : "";
}
