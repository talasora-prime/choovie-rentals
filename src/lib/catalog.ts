// A small sample catalog so every page renders before the database is wired in.
// The Movies catalog card swaps these for Postgres and Typesense. Titles are placeholders.

export type Format = "4K UHD" | "Blu-Ray" | "Blu-Ray + Blu-Ray 3D" | "DVD";

export type Title = {
  slug: string;
  name: string;
  kind: "movie" | "show";
  /** Film year. This is not the catalog date. */
  year: number;
  synopsis: string;
  rating: string;
  runtime: string;
  genres: string[];
  formats: Format[];
  /** Poster stand-in: two colours for a gradient until real posters are stored. */
  poster: [string, string];
  /** Supplied demo catalog date, YYYY-MM-DD. Not the film's release date. */
  catalogDate?: string;
  sound?: string;
  director?: string;
  cast?: string[];
  /** Official trailer. Absent when this sample has no verified link. */
  trailerUrl?: string;
  /** Public Choovie product page for this sample. Absent when no listing URL was supplied. */
  listingUrl?: string;
  posterSrc?: string;
  related?: string[];
};

export const titles: Title[] = [
  {
    slug: "made",
    name: "Made",
    kind: "movie",
    year: 2001,
    synopsis:
      "Two aspiring boxers and lifelong friends get involved in a money-laundering scheme through a low-level organized crime group.",
    rating: "R",
    runtime: "1h 35m",
    genres: ["Comedy", "Crime", "Drama"],
    formats: ["4K UHD", "Blu-Ray"],
    poster: ["#6b3fa0", "#1b0f3a"],
    catalogDate: "2026-09-15",
    sound: "TBA",
    director: "Jon Favreau",
    cast: ["Vince Vaughn", "Jon Favreau", "Sean Combs"],
    trailerUrl: "https://www.youtube.com/watch?v=b5WMY-nVAg0",
    listingUrl: "https://www.choovierentals.com/product/made/",
    posterSrc: "/titles/made.jpg",
    related: ["johnny-handsome", "undisputed", "eddington", "a-bridge-too-far", "night-of-the-juggler", "toy-story-5"],
  },
  {
    slug: "night-harbor",
    name: "Night Harbor",
    kind: "movie",
    year: 2025,
    synopsis: "Sample synopsis for a placeholder title.",
    rating: "R",
    runtime: "2h 04m",
    genres: ["Thriller"],
    formats: ["4K UHD", "Blu-Ray"],
    poster: ["#1f6f8b", "#0b1d33"],
  },
  {
    slug: "paper-moons",
    name: "Paper Moons",
    kind: "movie",
    year: 2024,
    synopsis: "Sample synopsis for a placeholder title.",
    rating: "PG",
    runtime: "1h 38m",
    genres: ["Animation", "Family"],
    formats: ["Blu-Ray", "DVD"],
    poster: ["#b5543a", "#2a0f12"],
  },
  {
    slug: "the-long-field",
    name: "The Long Field",
    kind: "movie",
    year: 2023,
    synopsis: "Sample synopsis for a placeholder title.",
    rating: "PG-13",
    runtime: "2h 11m",
    genres: ["Western"],
    formats: ["4K UHD", "Blu-Ray", "DVD"],
    poster: ["#557a2f", "#13200d"],
  },
  {
    slug: "signal",
    name: "Signal",
    kind: "movie",
    year: 2026,
    synopsis: "Sample synopsis for a placeholder title.",
    rating: "PG-13",
    runtime: "1h 47m",
    genres: ["Science Fiction"],
    formats: ["4K UHD", "Blu-Ray + Blu-Ray 3D"],
    poster: ["#2d3f9e", "#0a0f2b"],
  },
  {
    slug: "glasshouse",
    name: "Glasshouse",
    kind: "movie",
    year: 2022,
    synopsis: "Sample synopsis for a placeholder title.",
    rating: "R",
    runtime: "1h 59m",
    genres: ["Mystery"],
    formats: ["Blu-Ray", "DVD"],
    poster: ["#9e7a2d", "#21180a"],
  },
  {
    slug: "johnny-handsome",
    name: "Johnny Handsome",
    kind: "movie",
    year: 1989,
    synopsis: "Sample catalog entry. Facts beyond the title and year are not in this reference.",
    rating: "Not in this sample",
    runtime: "Not in this sample",
    genres: [],
    formats: [],
    poster: ["#1b0f3a", "#6b3fa0"],
    posterSrc: "/titles/johnny-handsome.jpg",
  },
  {
    slug: "undisputed",
    name: "Undisputed",
    kind: "movie",
    year: 2002,
    synopsis: "Sample catalog entry. Facts beyond the title and year are not in this reference.",
    rating: "Not in this sample",
    runtime: "Not in this sample",
    genres: [],
    formats: [],
    poster: ["#1b0f3a", "#6b3fa0"],
    posterSrc: "/titles/undisputed.jpg",
  },
  {
    slug: "eddington",
    name: "Eddington",
    kind: "movie",
    year: 2025,
    synopsis: "Sample catalog entry. Facts beyond the title and year are not in this reference.",
    rating: "Not in this sample",
    runtime: "Not in this sample",
    genres: [],
    formats: [],
    poster: ["#1b0f3a", "#6b3fa0"],
    posterSrc: "/titles/eddington.jpg",
  },
  {
    slug: "a-bridge-too-far",
    name: "A Bridge Too Far",
    kind: "movie",
    year: 1977,
    synopsis: "Sample catalog entry. Facts beyond the title and year are not in this reference.",
    rating: "Not in this sample",
    runtime: "Not in this sample",
    genres: [],
    formats: [],
    poster: ["#1b0f3a", "#6b3fa0"],
    posterSrc: "/titles/a-bridge-too-far.jpg",
  },
  {
    slug: "night-of-the-juggler",
    name: "Night of the Juggler",
    kind: "movie",
    year: 1980,
    synopsis: "Sample catalog entry. Facts beyond the title and year are not in this reference.",
    rating: "Not in this sample",
    runtime: "Not in this sample",
    genres: [],
    formats: [],
    poster: ["#1b0f3a", "#6b3fa0"],
    posterSrc: "/titles/night-of-the-juggler.jpg",
  },
  {
    slug: "toy-story-5",
    name: "Toy Story 5",
    kind: "movie",
    year: 2026,
    synopsis: "Sample catalog entry. Facts beyond the title and year are not in this reference.",
    rating: "Not in this sample",
    runtime: "Not in this sample",
    genres: [],
    formats: [],
    poster: ["#1b0f3a", "#6b3fa0"],
    posterSrc: "/titles/toy-story-5.jpg",
  },
];

export function findTitle(slug: string) {
  return titles.find((t) => t.slug === slug);
}

export function searchTitles(query: string, format?: string) {
  const q = query.trim().toLowerCase();
  return titles.filter(
    (t) => (!q || t.name.toLowerCase().includes(q)) && (!format || t.formats.includes(format as Format)),
  );
}
