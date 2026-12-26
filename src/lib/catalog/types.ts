// The catalog contract between the import, search, pages, queue and staff area. Safe to import in the browser.
export const FORMATS = ["4K UHD", "Blu-Ray", "Blu-Ray + Blu-Ray 3D", "DVD"] as const;
export type DiscFormat = (typeof FORMATS)[number];

/** How a format is written for people, and the short mark on a spine. */
export const FORMAT_LABEL: Record<DiscFormat, string> = {
  "4K UHD": "4K UHD",
  "Blu-Ray": "Blu-ray",
  "Blu-Ray + Blu-Ray 3D": "Blu-ray 3D",
  DVD: "DVD",
};
export const FORMAT_MARK: Record<DiscFormat, string> = { "4K UHD": "4K", "Blu-Ray": "BD", "Blu-Ray + Blu-Ray 3D": "3D", DVD: "DVD" };

export function isDiscFormat(value: unknown): value is DiscFormat {
  return typeof value === "string" && (FORMATS as readonly string[]).includes(value);
}

export type DiscOption = {
  discId: string;
  format: DiscFormat;
  features: string[];
  /** Copies on the shelf right now that nobody has reserved. */
  available: number;
};

/** Everything a poster, spine or list row needs. */
export type TitleCard = {
  id: string;
  slug: string;
  name: string;
  kind: "movie" | "show";
  year: number | null;
  rating: string | null;
  runtimeMinutes: number | null;
  posterKey: string;
  posterColor: string;
  comingSoon: boolean;
  /** YYYY-MM-DD of the disc release, or null when not announced. */
  releaseDate: string | null;
  /** One line under the name for TV, such as "Season 2, disc 1". */
  discLabel: string | null;
  discs: DiscOption[];
  /** One or two sentences, for the list view. */
  synopsis: string | null;
};

/** A search suggestion. A season is one of them: the card is its first disc, `seasonDiscs` says how many there are. */
export type SearchHit = TitleCard & { seasonDiscs: number };

export type TitleDetail = TitleCard & {
  tagline: string | null;
  genres: string[];
  director: string | null;
  cast: string[];
  label: string | null;
  trailerUrl: string | null;
  reviewsUrl: string | null;
  backdropKey: string | null;
  episodes: string | null;
  /** The other discs of the same show, in order. Empty for films. */
  siblings: TitleCard[];
};

export type CatalogSection = "movies" | "shows" | "coming-soon";
/** "match" is best match first. It is the default while someone searches and means nothing without words. */
export const SORTS = ["match", "newest", "oldest", "name", "year-new", "year-old", "release"] as const;
export type CatalogSort = (typeof SORTS)[number];

/** All of it lives in the URL. See parseCatalogQuery. */
export type CatalogQuery = {
  section: CatalogSection | "all";
  q: string;
  formats: DiscFormat[];
  features: string[];
  genres: string[];
  ratings: string[];
  labels: string[];
  /** Decade starts, such as 1980. */
  decades: number[];
  availableOnly: boolean;
  sort: CatalogSort;
  page: number;
  pageSize: number;
};

export type FacetValue = { value: string; label: string; count: number };
export type CatalogFacets = Record<"formats" | "features" | "genres" | "ratings" | "labels" | "decades", FacetValue[]>;
export type CatalogPage = { items: TitleCard[]; total: number; page: number; pageCount: number; facets: CatalogFacets };
