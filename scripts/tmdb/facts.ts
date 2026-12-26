// Turns TMDB answers into entries for data/catalog/titles.json. No network here.
import type { SourceTitle } from "../catalog-source";
import type { Candidate, Wish } from "./match";
import { starterDiscCount, starterDiscs } from "./starter";

type Named = { name: string };
type Image = { file_path: string; iso_639_1: string | null; vote_average?: number; vote_count?: number; width?: number };
type Video = { site: string; key: string; type: string; official?: boolean; name?: string; iso_639_1?: string; published_at?: string };
type Common = {
  id: number;
  overview?: string;
  tagline?: string;
  genres?: Named[];
  vote_count?: number;
  poster_path?: string | null;
  backdrop_path?: string | null;
  images?: { posters?: Image[]; backdrops?: Image[] };
  videos?: { results?: Video[] };
};
export type TmdbMovie = Common & {
  title: string;
  original_title?: string;
  release_date?: string;
  runtime?: number | null;
  imdb_id?: string | null;
  alternative_titles?: { titles?: { title: string }[] };
  credits?: { cast?: (Named & { order: number })[]; crew?: (Named & { job: string })[] };
  release_dates?: { results?: { iso_3166_1: string; release_dates: { certification: string; type: number }[] }[] };
};
export type TmdbShow = Common & {
  name: string;
  original_name?: string;
  first_air_date?: string;
  alternative_titles?: { results?: { title: string }[] };
  content_ratings?: { results?: { iso_3166_1: string; rating: string }[] };
  aggregate_credits?: { cast?: (Named & { order: number })[] };
  external_ids?: { imdb_id?: string | null; tvdb_id?: number | null };
};
export type TmdbSeason = Omit<Common, "id"> & { season_number: number; air_date?: string | null; episodes?: unknown[]; credits?: { cast?: (Named & { order: number })[] } };

const yearOf = (date?: string | null) => (date && /^\d{4}/.test(date) ? Number(date.slice(0, 4)) : null);
const text = (value?: string | null) => value?.trim() || null;

export function movieCandidate(movie: Pick<TmdbMovie, "id" | "title" | "original_title" | "release_date" | "alternative_titles">): Candidate {
  const others = movie.alternative_titles?.titles?.map((item) => item.title) ?? [];
  return { id: movie.id, year: yearOf(movie.release_date), names: [movie.title, movie.original_title ?? "", ...others].filter(Boolean) };
}

export function showCandidate(show: Pick<TmdbShow, "id" | "name" | "original_name" | "first_air_date" | "alternative_titles">): Candidate {
  const others = show.alternative_titles?.results?.map((item) => item.title) ?? [];
  return { id: show.id, year: yearOf(show.first_air_date), names: [show.name, show.original_name ?? "", ...others].filter(Boolean) };
}

/** TV genres come in pairs. Films and shows share one filter, so they get the film names. */
const GENRES: Record<string, string[]> = {
  "Action & Adventure": ["Action", "Adventure"],
  "Sci-Fi & Fantasy": ["Science Fiction", "Fantasy"],
  "War & Politics": ["War"],
  Kids: ["Family"],
  Soap: ["Drama"],
  "TV Movie": [],
};
export const genreNames = (genres: Named[] = []) => [...new Set(genres.flatMap(({ name }) => GENRES[name] ?? [name]))];

/** The US cinema rating. Other US releases only when there was none in cinemas. */
export function usMovieRating(movie: TmdbMovie): string | null {
  const dates = movie.release_dates?.results?.find((item) => item.iso_3166_1 === "US")?.release_dates ?? [];
  const order = [3, 2, 1, 4, 5, 6];
  return [...dates].filter((item) => item.certification).sort((a, b) => order.indexOf(a.type) - order.indexOf(b.type))[0]?.certification ?? null;
}

/** Official YouTube trailers in English, best first. Fan uploads and teasers are never used. */
export function officialTrailers(videos?: Common["videos"]): string[] {
  return (videos?.results ?? [])
    .filter((item) => item.site === "YouTube" && item.type === "Trailer" && item.official && (item.iso_639_1 ?? "en") === "en" && /^[\w-]{11}$/.test(item.key))
    .sort((a, b) => Number(/official trailer/i.test(b.name ?? "")) - Number(/official trailer/i.test(a.name ?? "")) || (a.published_at ?? "").localeCompare(b.published_at ?? ""))
    .map((item) => `https://www.youtube.com/watch?v=${item.key}`);
}

const better = (a: Image, b: Image) => (b.vote_average ?? 0) - (a.vote_average ?? 0) || (b.vote_count ?? 0) - (a.vote_count ?? 0) || (b.width ?? 0) - (a.width ?? 0);
const inLanguage = (images: Image[] | undefined, language: string | null) => (images ?? []).filter((item) => (item.iso_639_1 || null) === language && (item.width ?? 1000) >= 500).sort(better);

/** English first, then without text. TMDB's own choice wins when it is one of those. */
export function choosePoster(entry: Pick<Common, "images" | "poster_path">): { path: string | null; foreign: boolean } {
  const english = inLanguage(entry.images?.posters, "en");
  const silent = inLanguage(entry.images?.posters, null);
  const own = entry.poster_path ?? null;
  if (own && english.some((item) => item.file_path === own)) return { path: own, foreign: false };
  const path = english[0]?.file_path ?? silent[0]?.file_path;
  return path ? { path, foreign: false } : { path: own, foreign: own !== null };
}

export function chooseBackdrop(entry: Pick<Common, "images" | "backdrop_path">): string | null {
  return inLanguage(entry.images?.backdrops, null)[0]?.file_path ?? entry.backdrop_path ?? null;
}

const people = (cast: (Named & { order: number })[] = []) => [...cast].sort((a, b) => a.order - b.order).slice(0, 6).map((item) => item.name);

/** Leaves out empty values, so the file stays small and the import writes null. */
function tidy(entry: SourceTitle): SourceTitle {
  const required = new Set(["year", "rating", "runtimeMinutes", "director", "synopsis", "releaseDate"]);
  return Object.fromEntries(Object.entries(entry).filter(([key, value]) => required.has(key) || (value !== null && value !== undefined && value !== ""))) as SourceTitle;
}

export function movieEntry(wish: Wish, movie: TmdbMovie, slug: string): SourceTitle {
  const poster = choosePoster(movie).path;
  const backdrop = chooseBackdrop(movie);
  const imdbId = text(movie.imdb_id) ?? undefined;
  return tidy({
    slug,
    name: wish.name,
    kind: "movie",
    year: wish.year,
    rating: usMovieRating(movie),
    runtimeMinutes: movie.runtime || null,
    genres: genreNames(movie.genres),
    director: movie.credits?.crew?.filter((item) => item.job === "Director").map((item) => item.name).join(", ") || null,
    cast: people(movie.credits?.cast),
    formats: starterDiscs(wish),
    synopsis: text(movie.overview),
    poster: poster ? { tmdb: poster } : undefined,
    backdrop: backdrop ? { tmdb: backdrop } : undefined,
    tagline: text(movie.tagline) ?? undefined,
    label: wish.label,
    trailerUrl: officialTrailers(movie.videos)[0],
    reviewsUrl: imdbId && `https://www.imdb.com/title/${imdbId}/`,
    ...(wish.comingSoon ? { comingSoon: true, releaseDate: wish.releaseDate ?? null } : {}),
    tmdbId: movie.id,
    imdbId,
    popularity: movie.vote_count ?? 0,
    source: "tmdb",
  });
}

/** One entry per disc. All discs of a season share the facts and the poster. */
export function seasonEntries(wish: Wish, show: TmdbShow, season: TmdbSeason, seriesSlug: string, knownDiscs = 0): SourceTitle[] {
  const own = choosePoster(season);
  const poster = own.path && !own.foreign ? own.path : (choosePoster(show).path ?? own.path);
  const backdrop = chooseBackdrop(show);
  const year = yearOf(season.air_date) ?? wish.year;
  const tvdbId = show.external_ids?.tvdb_id ?? undefined;
  const number = season.season_number;
  const count = wish.discs ?? (knownDiscs || starterDiscCount(season.episodes?.length ?? 0));
  return Array.from({ length: count }, (_, index) =>
    tidy({
      slug: `${seriesSlug}-s${number}-d${index + 1}`,
      name: wish.name,
      kind: "show",
      year,
      rating: show.content_ratings?.results?.find((item) => item.iso_3166_1 === "US")?.rating || null,
      runtimeMinutes: null,
      genres: genreNames(show.genres),
      director: null,
      cast: people(season.credits?.cast?.length ? season.credits.cast : show.aggregate_credits?.cast),
      formats: starterDiscs({ ...wish, year }),
      synopsis: text(season.overview) ?? text(show.overview),
      poster: poster ? { tmdb: poster } : undefined,
      backdrop: backdrop ? { tmdb: backdrop } : undefined,
      label: wish.label,
      trailerUrl: [...officialTrailers(season.videos), ...(number === 1 ? officialTrailers(show.videos) : [])][0],
      reviewsUrl: tvdbId ? `https://www.thetvdb.com/dereferrer/series/${tvdbId}` : undefined,
      ...(wish.comingSoon ? { comingSoon: true, releaseDate: wish.releaseDate ?? null } : {}),
      seriesSlug,
      seriesName: wish.name,
      seasonNumber: number,
      discNumber: index + 1,
      tmdbId: show.id,
      imdbId: text(show.external_ids?.imdb_id) ?? undefined,
      tvdbId,
      popularity: show.vote_count ?? 0,
      source: "tmdb",
    }),
  );
}

export function slugOf(name: string): string {
  return name.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/&/g, " and ").replace(/['’*]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

/** Hand-checked facts stay. TMDB fills what is empty and brings the sharper poster. Returns the differences for the report. */
export function mergeEntry(present: SourceTitle | undefined, fresh: SourceTitle): { entry: SourceTitle; differs: string[] } {
  if (!present || present.source === "tmdb") return { entry: fresh, differs: [] };
  const known = Object.fromEntries(Object.entries(present).filter(([, value]) => value !== null && !(Array.isArray(value) && value.length === 0)));
  const entry = { ...fresh, ...known, slug: present.slug, source: present.source ?? "repo", poster: fresh.poster ?? present.poster } as SourceTitle;
  if (fresh.popularity !== undefined) entry.popularity = fresh.popularity;
  const differs: string[] = [];
  if (present.rating && fresh.rating && present.rating !== fresh.rating) differs.push(`rating ${present.rating}, TMDB ${fresh.rating}`);
  if (present.runtimeMinutes && fresh.runtimeMinutes && Math.abs(present.runtimeMinutes - fresh.runtimeMinutes) > 2) differs.push(`runtime ${present.runtimeMinutes}, TMDB ${fresh.runtimeMinutes}`);
  if (present.year && fresh.year && present.year !== fresh.year) differs.push(`year ${present.year}, TMDB ${fresh.year}`);
  const names = (value: string | null) => (value ?? "").split(", ").sort().join(", ");
  if (present.director && fresh.director && names(present.director) !== names(fresh.director)) differs.push(`director ${present.director}, TMDB ${fresh.director}`);
  return { entry, differs };
}
