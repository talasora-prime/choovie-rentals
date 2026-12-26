import path from "node:path";

// The shape of data/catalog/titles.json. import-tmdb.ts writes it, build-posters.ts and import-catalog.ts read it.
export type SourceDisc = { format: string; features?: string[]; copies?: number; replacementCents?: number; previewData?: boolean };
export type SourceImage = { file?: string; tmdb?: string };

export type SourceTitle = {
  slug: string;
  name: string;
  kind: "movie" | "show";
  year: number | null;
  rating: string | null;
  runtimeMinutes: number | null;
  genres: string[];
  director: string | null;
  cast: string[];
  formats: SourceDisc[];
  synopsis: string | null;
  poster?: SourceImage;
  backdrop?: SourceImage;
  tagline?: string;
  label?: string;
  trailerUrl?: string;
  reviewsUrl?: string;
  comingSoon?: boolean;
  releaseDate?: string | null;
  addedAt?: string;
  seriesSlug?: string;
  seriesName?: string;
  seasonNumber?: number;
  discNumber?: number;
  episodes?: string;
  tmdbId?: number;
  imdbId?: string;
  tvdbId?: number;
  popularity?: number;
  /** "tmdb" entries are rewritten by the importer. All others were checked by hand: the importer only fills their gaps. */
  source?: string;
};

export type PosterRecord = { key: string; color: string; backdrop?: string };

/** Folder with titles.json, wishlist.json and posters.json. */
export const catalogDir = () => process.env.CATALOG_DIR ?? "data/catalog";

/** Where our own copy of a TMDB picture lives in the repo. TMDB names never change content, so the name is enough. */
export function repoImage(kind: "poster" | "backdrop", tmdb: string): string {
  if (!/^\/[A-Za-z0-9]+\.(jpg|png)$/.test(tmdb)) throw new Error(`Not a TMDB image path: ${tmdb}`);
  return path.join("data", kind === "poster" ? "posters/tmdb" : "backdrops", `${path.parse(tmdb).name}.avif`);
}
