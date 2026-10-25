import { normalizeSort, parseYearRange, sortLabel, type SortId } from "./coming-soon";

export const SHOWS_PAGE_SIZE = 8;
export const SHOWS_YEAR_MIN = 1930;
export const SHOWS_YEAR_MAX = 2026;
export const SHOWS_DEFAULT_YEAR = `${SHOWS_YEAR_MIN}-${SHOWS_YEAR_MAX}`;

/** Visible label first, stored catalog value second. Blu-ray + Digital is the prototype name for the combo disc. */
export const SHOW_FORMAT_OPTIONS = [
  { value: "4K UHD", label: "4K Ultra HD" },
  { value: "Blu-Ray", label: "Blu-ray" },
  { value: "DVD", label: "DVD" },
  { value: "Blu-Ray + Blu-Ray 3D", label: "Blu-ray + Digital" },
  { value: "SD on Blu-Ray", label: "SD on Blu-Ray" },
] as const;

const FORMAT_ALIASES: Record<string, string> = {};
for (const option of SHOW_FORMAT_OPTIONS) {
  FORMAT_ALIASES[option.value.toLowerCase()] = option.value;
  FORMAT_ALIASES[option.label.toLowerCase()] = option.value;
}
FORMAT_ALIASES["4k uhd"] = "4K UHD";
FORMAT_ALIASES["blu-ray"] = "Blu-Ray";

/** The open genre group. Later entries sit behind See more. */
export const SHOW_GENRES = [
  { label: "Action & Adventure", match: ["Action", "Adventure"] },
  { label: "Animation", match: ["Animation"] },
  { label: "Comedy", match: ["Comedy"] },
  { label: "Crime", match: ["Crime"] },
  { label: "Drama", match: ["Drama"] },
  { label: "Sci-Fi & Fantasy", match: ["Science Fiction", "Sci-Fi", "Fantasy"] },
  { label: "Mystery", match: ["Mystery"] },
  { label: "Thriller", match: ["Thriller"] },
  { label: "Family", match: ["Family"] },
] as const;

export const SHOW_GENRE_PREVIEW = 6;

/** The open rating group. TV-Y7 and TV-Y sit behind See more. */
export const SHOW_RATINGS = ["TV-G", "TV-PG", "TV-14", "TV-MA", "TV-Y7", "TV-Y"] as const;
export const SHOW_RATING_PREVIEW = 4;

export const SHOW_DECADES = ["2020", "2010", "2000", "1990", "1980", "1970", "1960", "1950", "1940", "1930"] as const;

export const SHOW_SORTS = [
  { id: "name", label: "Name" },
  { id: "newest", label: "Newest" },
  { id: "release-year-asc", label: "Release Year" },
] as const;

export type ShowsQuery = {
  s: string;
  formats: string[];
  genres: string[];
  ratings: string[];
  decades: string[];
  year: string;
  page: number;
  orderby: SortId;
};

type RawQuery = {
  s?: string | string[];
  format?: string | string[];
  genre?: string | string[];
  rating?: string | string[];
  decade?: string | string[];
  year?: string | string[];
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

function unique(values: string[]) {
  return values.filter((value, index) => value && values.indexOf(value) === index);
}

export function canonicalShowFormat(value: string) {
  return FORMAT_ALIASES[value.trim().toLowerCase()] ?? "";
}

export function isShowsDefaultYear(value: string | undefined) {
  const range = parseYearRange(value);
  return !value?.trim() || (range?.from === SHOWS_YEAR_MIN && range.to === SHOWS_YEAR_MAX);
}

/** The year sent to search. An empty value is the reference range, 1930–2026. */
export function showsSearchYear(value: string) {
  return isShowsDefaultYear(value) ? SHOWS_DEFAULT_YEAR : value.trim();
}

/** Prototype genre labels become the genre strings stored on a disc. */
export function expandShowGenres(selected: readonly string[]) {
  const out: string[] = [];
  for (const genre of selected) {
    const known = SHOW_GENRES.find((item) => item.label === genre);
    for (const match of known ? known.match : [genre]) {
      if (!out.includes(match)) out.push(match);
    }
  }
  return out;
}

/** One decade is that ten-year span. Several decades cover the years from the earliest start through the latest end. */
export function decadeYear(decades: readonly string[]) {
  const starts = decades.map((decade) => Number(decade)).filter((year) => Number.isInteger(year));
  if (starts.length === 0) return "";
  const from = Math.min(...starts);
  const to = Math.max(...starts) + 9;
  return `${from}-${to}`;
}

export function showSortLabel(orderby: string | undefined) {
  const id = normalizeSort(orderby);
  return SHOW_SORTS.find((sort) => sort.id === id)?.label ?? sortLabel(id);
}

export function parseShowsQuery(raw: RawQuery): ShowsQuery {
  const parsedPage = Number(first(raw.page));
  const year = first(raw.year).trim();
  const ratings = unique(many(raw.rating)).filter((rating) => (SHOW_RATINGS as readonly string[]).includes(rating));
  const decades = unique(many(raw.decade)).filter((decade) => (SHOW_DECADES as readonly string[]).includes(decade));
  return {
    s: first(raw.s).trim(),
    formats: unique(many(raw.format).map(canonicalShowFormat)),
    genres: unique(many(raw.genre)),
    ratings,
    decades,
    year: isShowsDefaultYear(year) ? "" : year,
    page: Number.isInteger(parsedPage) && parsedPage > 0 ? parsedPage : 1,
    orderby: normalizeSort(first(raw.orderby)),
  };
}

export function showsPath(query: ShowsQuery, patch: Partial<ShowsQuery> = {}) {
  const next = { ...query, ...patch };
  const params = new URLSearchParams();
  if (next.s) params.set("s", next.s);
  for (const format of next.formats) params.append("format", format);
  for (const genre of next.genres) params.append("genre", genre);
  for (const rating of next.ratings) params.append("rating", rating);
  for (const decade of next.decades) params.append("decade", decade);
  if (next.year && !isShowsDefaultYear(next.year)) params.set("year", next.year);
  if (next.orderby !== "newest") params.set("orderby", next.orderby);
  if (next.page > 1) params.set("page", String(next.page));
  const qs = params.toString();
  return qs ? `/product-type/tv-shows?${qs}` : "/product-type/tv-shows";
}

export function clearShowsFilters(query: ShowsQuery) {
  return showsPath(query, { s: "", formats: [], genres: [], ratings: [], decades: [], year: "", page: 1 });
}

export const emptyShowsQuery: ShowsQuery = {
  s: "",
  formats: [],
  genres: [],
  ratings: [],
  decades: [],
  year: "",
  page: 1,
  orderby: "newest",
};
