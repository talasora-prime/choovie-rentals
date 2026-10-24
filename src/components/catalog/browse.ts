import type { Title } from "@/lib/catalog";

export const MOVIE_FORMATS = ["4K UHD", "Blu-Ray", "Blu-Ray + Blu-Ray 3D", "DVD"] as const;

export const SORTS = [
  { id: "newest", label: "Newest" },
  { id: "oldest", label: "Oldest" },
  { id: "title", label: "Title" },
] as const;

export type SortId = (typeof SORTS)[number]["id"];
export type ViewId = "grid" | "list";

export type MovieQuery = {
  s: string;
  format: string;
  genres: string[];
  ratings: string[];
  from: string;
  to: string;
  sort: SortId;
  view: ViewId;
};

const SORT_IDS: Record<string, true> = { newest: true, oldest: true, title: true };

export function readList(value: string | string[] | undefined) {
  const values = Array.isArray(value) ? value : value ? [value] : [];
  return [...new Set(values.map((item) => item.trim()).filter(Boolean))];
}

export function readMovieQuery(raw: {
  s?: string | string[];
  format?: string | string[];
  genre?: string | string[];
  rating?: string | string[];
  from?: string | string[];
  to?: string | string[];
  sort?: string | string[];
  view?: string | string[];
}): MovieQuery {
  const sort = readList(raw.sort)[0] ?? "newest";
  const view = readList(raw.view)[0];
  return {
    s: readList(raw.s)[0] ?? "",
    format: readList(raw.format)[0] ?? "",
    genres: readList(raw.genre),
    ratings: readList(raw.rating),
    from: readList(raw.from)[0] ?? "",
    to: readList(raw.to)[0] ?? "",
    sort: SORT_IDS[sort] ? (sort as SortId) : "newest",
    view: view === "list" ? "list" : "grid",
  };
}

export function movieHref(query: MovieQuery, patch: Partial<MovieQuery> = {}) {
  const next = { ...query, ...patch };
  const params = new URLSearchParams();
  if (next.s) params.set("s", next.s);
  if (next.format) params.set("format", next.format);
  for (const genre of next.genres) params.append("genre", genre);
  for (const rating of next.ratings) params.append("rating", rating);
  if (next.from) params.set("from", next.from);
  if (next.to) params.set("to", next.to);
  if (next.sort !== "newest") params.set("sort", next.sort);
  if (next.view === "list") params.set("view", "list");
  const search = params.toString();
  return search ? `/product-type/movies?${search}` : "/product-type/movies";
}

function yearValue(value: string) {
  if (!/^\d{4}$/.test(value)) return null;
  const year = Number(value);
  return year >= 1800 && year <= 2200 ? year : null;
}

export function refineMovies(items: Title[], query: MovieQuery) {
  const from = yearValue(query.from);
  const to = yearValue(query.to);
  const filtered = items.filter((title) => {
    if (query.genres.length > 0 && !query.genres.some((genre) => title.genres.includes(genre))) return false;
    if (query.ratings.length > 0 && !query.ratings.includes(title.rating)) return false;
    if (from !== null && title.year < from) return false;
    if (to !== null && title.year > to) return false;
    return true;
  });
  const sorted = [...filtered];
  if (query.sort === "title") {
    sorted.sort((a, b) => a.name.localeCompare(b.name) || b.year - a.year);
  } else if (query.sort === "oldest") {
    sorted.sort((a, b) => a.year - b.year || a.name.localeCompare(b.name));
  } else {
    sorted.sort((a, b) => b.year - a.year || a.name.localeCompare(b.name));
  }
  return sorted;
}

export function optionsFrom(items: Title[], pick: (title: Title) => string[]) {
  return [...new Set(items.flatMap(pick).filter(Boolean))].sort((a, b) => a.localeCompare(b));
}

export function hasLocalRefinement(query: MovieQuery) {
  return query.genres.length > 0 || query.ratings.length > 0 || query.from.length > 0 || query.to.length > 0;
}
