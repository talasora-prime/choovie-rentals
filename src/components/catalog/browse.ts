import type { Title } from "@/lib/catalog";

export const MOVIE_FORMATS = ["4K UHD", "Blu-Ray", "Blu-Ray + Blu-Ray 3D", "DVD"] as const;

export const SORTS = [
  { id: "name", label: "Name" },
  { id: "newest", label: "Newest" },
  { id: "release-year", label: "Release year" },
] as const;

export const PAGE_SIZE = 24;

export type SortId = (typeof SORTS)[number]["id"];
export type ViewId = "grid" | "list";

export type MovieQuery = {
  s: string;
  format: string;
  genres: string[];
  genreSearch: string;
  ratings: string[];
  sounds: string[];
  boutiques: string[];
  from: string;
  to: string;
  orderby: SortId;
  page: number;
  view: ViewId;
};

const SORT_IDS: Record<string, true> = { name: true, newest: true, "release-year": true };

export function readList(value: string | string[] | undefined) {
  const values = Array.isArray(value) ? value : value ? [value] : [];
  return [...new Set(values.map((item) => item.trim()).filter(Boolean))];
}

export function readMovieQuery(raw: {
  s?: string | string[];
  format?: string | string[];
  genre?: string | string[];
  genreSearch?: string | string[];
  rating?: string | string[];
  sound?: string | string[];
  boutique?: string | string[];
  from?: string | string[];
  to?: string | string[];
  orderby?: string | string[];
  page?: string | string[];
  view?: string | string[];
}): MovieQuery {
  const orderby = readList(raw.orderby)[0] ?? "newest";
  const view = readList(raw.view)[0];
  const parsedPage = Number(readList(raw.page)[0] ?? "1");
  return {
    s: readList(raw.s)[0] ?? "",
    format: readList(raw.format)[0] ?? "",
    genres: readList(raw.genre),
    genreSearch: readList(raw.genreSearch)[0] ?? "",
    ratings: readList(raw.rating),
    sounds: readList(raw.sound),
    boutiques: readList(raw.boutique),
    from: readList(raw.from)[0] ?? "",
    to: readList(raw.to)[0] ?? "",
    orderby: SORT_IDS[orderby] ? (orderby as SortId) : "newest",
    page: Number.isInteger(parsedPage) && parsedPage > 0 ? parsedPage : 1,
    view: view === "list" ? "list" : "grid",
  };
}

export function movieHref(query: MovieQuery, patch: Partial<MovieQuery> = {}, resetPage = true) {
  const next = { ...query, ...patch, page: resetPage && patch.page === undefined ? 1 : patch.page ?? query.page };
  const params = new URLSearchParams();
  if (next.s) params.set("s", next.s);
  if (next.format) params.set("format", next.format);
  for (const genre of next.genres) params.append("genre", genre);
  if (next.genreSearch) params.set("genreSearch", next.genreSearch);
  for (const rating of next.ratings) params.append("rating", rating);
  for (const sound of next.sounds) params.append("sound", sound);
  for (const boutique of next.boutiques) params.append("boutique", boutique);
  if (next.from) params.set("from", next.from);
  if (next.to) params.set("to", next.to);
  if (next.orderby !== "newest") params.set("orderby", next.orderby);
  if (next.page > 1) params.set("page", String(next.page));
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
  const genreQuery = query.genreSearch.trim().toLowerCase();
  const filtered = items.filter((title) => {
    if (query.genres.length > 0 && !query.genres.some((genre) => title.genres.includes(genre))) return false;
    if (genreQuery && !title.genres.some((genre) => genre.toLowerCase().includes(genreQuery))) return false;
    if (query.ratings.length > 0 && !query.ratings.includes(title.rating)) return false;
    if (query.sounds.length > 0 && !query.sounds.includes(title.sound ?? "")) return false;
    if (query.boutiques.length > 0 && !query.boutiques.includes(title.boutique ?? "")) return false;
    if (from !== null && title.year < from) return false;
    if (to !== null && title.year > to) return false;
    return true;
  });
  const sorted = [...filtered];
  if (query.orderby === "name") sorted.sort((a, b) => a.name.localeCompare(b.name) || b.year - a.year);
  else if (query.orderby === "release-year") sorted.sort((a, b) => a.year - b.year || a.name.localeCompare(b.name));
  else sorted.sort((a, b) => b.year - a.year || a.name.localeCompare(b.name));
  return sorted;
}

export function pageMovies(items: Title[], page: number, size = PAGE_SIZE) {
  const pages = Math.max(1, Math.ceil(items.length / size));
  const current = Math.min(Math.max(1, page), pages);
  return { items: items.slice((current - 1) * size, current * size), page: current, pages };
}
export function optionsFrom(items: Title[], pick: (title: Title) => string[]) {
  return [...new Set(items.flatMap(pick).filter(Boolean))].sort((a, b) => a.localeCompare(b));
}

export function hasLocalRefinement(query: MovieQuery) {
  return query.genres.length > 0 || query.genreSearch.length > 0 || query.ratings.length > 0 || query.sounds.length > 0 || query.boutiques.length > 0 || query.from.length > 0 || query.to.length > 0;
}
