// Frozen demo rows copied from src/lib/catalog.ts at 14a9dea71ced65da03dcf7153e49575ec0ec7596.
// Repository demo sample, not a verified production catalog.
import { classifyTimestampText } from "./catalog-upgrade";

export type CatalogDemoRow = {
  slug: string;
  name: string;
  kind: "movie" | "show";
  year: number;
  synopsis: string;
  rating: string;
  genres: readonly string[];
  comingSoon: boolean;
  releaseDate: string | null;
};

export const catalogDemoRows: readonly CatalogDemoRow[] = [
  {
    slug: "made",
    name: "Made",
    kind: "movie",
    year: 2001,
    synopsis: "Two aspiring boxers and lifelong friends get involved in a money-laundering scheme through a low-level organized crime group.",
    rating: "R",
    genres: ["Comedy", "Crime", "Drama"],
    comingSoon: false,
    releaseDate: null,
  },
  {
    slug: "night-harbor",
    name: "Night Harbor",
    kind: "movie",
    year: 2025,
    synopsis: "Sample synopsis for a placeholder title.",
    rating: "R",
    genres: ["Thriller"],
    comingSoon: false,
    releaseDate: null,
  },
  {
    slug: "paper-moons",
    name: "Paper Moons",
    kind: "movie",
    year: 2024,
    synopsis: "Sample synopsis for a placeholder title.",
    rating: "PG",
    genres: ["Animation", "Family"],
    comingSoon: false,
    releaseDate: null,
  },
  {
    slug: "the-long-field",
    name: "The Long Field",
    kind: "movie",
    year: 2023,
    synopsis: "Sample synopsis for a placeholder title.",
    rating: "PG-13",
    genres: ["Western"],
    comingSoon: false,
    releaseDate: null,
  },
  {
    slug: "signal",
    name: "Signal",
    kind: "movie",
    year: 2026,
    synopsis: "Sample synopsis for a placeholder title.",
    rating: "PG-13",
    genres: ["Science Fiction"],
    comingSoon: false,
    releaseDate: null,
  },
  {
    slug: "glasshouse",
    name: "Glasshouse",
    kind: "movie",
    year: 2022,
    synopsis: "Sample synopsis for a placeholder title.",
    rating: "R",
    genres: ["Mystery"],
    comingSoon: false,
    releaseDate: null,
  },
  {
    slug: "johnny-handsome",
    name: "Johnny Handsome",
    kind: "movie",
    year: 1989,
    synopsis: "Sample catalog entry. Facts beyond the title and year are not in this reference.",
    rating: "Not in this sample",
    genres: [],
    comingSoon: false,
    releaseDate: null,
  },
  {
    slug: "undisputed",
    name: "Undisputed",
    kind: "movie",
    year: 2002,
    synopsis: "Sample catalog entry. Facts beyond the title and year are not in this reference.",
    rating: "Not in this sample",
    genres: [],
    comingSoon: false,
    releaseDate: null,
  },
  {
    slug: "eddington",
    name: "Eddington",
    kind: "movie",
    year: 2025,
    synopsis: "Sample catalog entry. Facts beyond the title and year are not in this reference.",
    rating: "Not in this sample",
    genres: [],
    comingSoon: false,
    releaseDate: null,
  },
  {
    slug: "a-bridge-too-far",
    name: "A Bridge Too Far",
    kind: "movie",
    year: 1977,
    synopsis: "Sample catalog entry. Facts beyond the title and year are not in this reference.",
    rating: "Not in this sample",
    genres: [],
    comingSoon: false,
    releaseDate: null,
  },
  {
    slug: "night-of-the-juggler",
    name: "Night of the Juggler",
    kind: "movie",
    year: 1980,
    synopsis: "Sample catalog entry. Facts beyond the title and year are not in this reference.",
    rating: "Not in this sample",
    genres: [],
    comingSoon: false,
    releaseDate: null,
  },
  {
    slug: "toy-story-5",
    name: "Toy Story 5",
    kind: "movie",
    year: 2026,
    synopsis: "Sample catalog entry. Facts beyond the title and year are not in this reference.",
    rating: "Not in this sample",
    genres: [],
    comingSoon: false,
    releaseDate: null,
  },
  {
    slug: "mutiny",
    name: "Mutiny",
    kind: "movie",
    year: 2026,
    synopsis: "Framed for his boss’s murder, Cole Reed boards a cargo ship to uncover the truth.",
    rating: "R",
    genres: ["Action", "Thriller"],
    comingSoon: true,
    releaseDate: null,
  },
  {
    slug: "ice-cream-man",
    name: "Ice Cream Man",
    kind: "movie",
    year: 2026,
    synopsis: "An ice cream man’s sweet treats bring horrifying consequences to an idyllic summer town.",
    rating: "NR",
    genres: ["Horror"],
    comingSoon: true,
    releaseDate: null,
  },
  {
    slug: "coyote-vs-acme",
    name: "Coyote vs. Acme",
    kind: "movie",
    year: 2026,
    synopsis: "After too many failed products, Wile E. Coyote takes on the Acme corporation.",
    rating: "PG",
    genres: ["Adventure", "Comedy", "Family"],
    comingSoon: true,
    releaseDate: null,
  },
  {
    slug: "the-uprising",
    name: "The Uprising",
    kind: "movie",
    year: 2026,
    synopsis: "A peasant leads a rebellion as war and plague ravage 14th-century England.",
    rating: "R",
    genres: ["Action", "Drama", "History"],
    comingSoon: true,
    releaseDate: null,
  },
  {
    slug: "practical-magic-2",
    name: "Practical Magic 2",
    kind: "movie",
    year: 2026,
    synopsis: "The Owens sisters confront a dark curse threatening their family.",
    rating: "PG-13",
    genres: ["Comedy", "Fantasy", "Romance"],
    comingSoon: true,
    releaseDate: null,
  },
  {
    slug: "little-nicky",
    name: "Little Nicky",
    kind: "movie",
    year: 2000,
    synopsis: "The lord of darkness’s decision about his throne sends his sons into turmoil.",
    rating: "PG-13",
    genres: ["Comedy", "Fantasy"],
    comingSoon: true,
    releaseDate: "2000-11-10",
  },
  {
    slug: "funny-farm-spies-like-us",
    name: "Funny Farm - Spies Like Us - Double Feature",
    kind: "movie",
    year: 1988,
    synopsis: "Sportswriter Andy Farmer and his wife Elizabeth trade city life for the country.",
    rating: "PG",
    genres: ["Comedy"],
    comingSoon: true,
    releaseDate: "2010-07-06",
  },
  {
    slug: "last-man-standing-the-last-boyscout",
    name: "Last Man Standing - The Last Boyscout - Double Feature",
    kind: "movie",
    year: 1996,
    synopsis: "A mysterious stranger is drawn into a bitter war between Prohibition-era gangs.",
    rating: "R",
    genres: ["Action", "Crime", "Drama", "Western"],
    comingSoon: true,
    releaseDate: "2010-07-06",
  }
];

export const catalogDemoSlugs: readonly string[] = catalogDemoRows.map((row) => row.slug);

export type CatalogDemoStoredRow = {
  slug: string;
  name: string;
  year: number | null;
  synopsis: string | null;
  rating: string | null;
  genres: readonly string[] | null;
  comingSoon: boolean;
  releaseDateText: string | null;
};

export type CatalogDemoSummary = {
  scopedPresent: number;
  scopedMissing: number;
  comingSoon: number;
  dated: number;
  conflicts: number;
  richer: number;
  unrelated: number;
};

function sameList(actual: readonly string[] | null, expected: readonly string[]) {
  if (!actual) return false;
  return actual.length === expected.length && actual.every((item, index) => item === expected[index]);
}

function membershipDiffers(row: CatalogDemoStoredRow, proposal: CatalogDemoRow) {
  const date = classifyTimestampText(row.releaseDateText);
  const dateMatches = proposal.releaseDate === null
    ? date.status === "absent"
    : date.status === "calendar" && date.iso === proposal.releaseDate;
  return row.comingSoon !== proposal.comingSoon || !dateMatches;
}

function contentDiffers(row: CatalogDemoStoredRow, proposal: CatalogDemoRow) {
  return row.name !== proposal.name
    || row.year !== proposal.year
    || row.synopsis !== proposal.synopsis
    || row.rating !== proposal.rating
    || !sameList(row.genres, proposal.genres);
}

/** Counts for the read-only catalog demo report. Missing slugs are not conflicts. */
export function summarizeCatalogDemo(stored: readonly CatalogDemoStoredRow[]): CatalogDemoSummary {
  const expected = new Map(catalogDemoRows.map((row) => [row.slug, row]));
  const seen = new Set<string>();
  let comingSoon = 0;
  let dated = 0;
  let conflicts = 0;
  let richer = 0;
  let unrelated = 0;
  for (const row of stored) {
    const proposal = expected.get(row.slug);
    if (!proposal) {
      unrelated += 1;
      continue;
    }
    if (seen.has(row.slug)) continue;
    seen.add(row.slug);
    if (row.comingSoon) comingSoon += 1;
    if (row.releaseDateText != null && row.releaseDateText.trim() !== "") dated += 1;
    if (membershipDiffers(row, proposal)) conflicts += 1;
    if (contentDiffers(row, proposal)) richer += 1;
  }
  return {
    scopedPresent: seen.size,
    scopedMissing: catalogDemoRows.length - seen.size,
    comingSoon,
    dated,
    conflicts,
    richer,
    unrelated,
  };
}
