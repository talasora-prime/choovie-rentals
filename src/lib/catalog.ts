// A small sample catalog so every page renders before the database is wired in.
// The Movies catalog card swaps these for Postgres and Typesense. Titles are placeholders.
import { featuredMovies } from "./featured-movies";

export type Format = "4K UHD" | "Blu-Ray" | "Blu-Ray + Blu-Ray 3D" | "DVD";

export type Title = {
  slug: string;
  name: string;
  kind: "movie" | "show";
  year: number;
  synopsis: string;
  rating: string;
  runtime: string;
  genres: string[];
  formats: Format[];
  sound?: string;
  boutique?: string;
  director?: string;
  cast?: string[];
  /** Poster stand-in: two colours for a gradient until real posters are stored. */
  poster: [string, string];
};

export const titles: Title[] = [...featuredMovies,
  {
    slug: "made",
    name: "Made",
    kind: "movie",
    year: 2001,
    synopsis: "Two aspiring boxers and lifelong friends become involved in a money-laundering scheme.",
    rating: "R",
    runtime: "1h 35m",
    genres: ["Comedy", "Crime", "Drama"],
    formats: ["4K UHD", "Blu-Ray"],
    director: "Jon Favreau",
    cast: ["Vince Vaughn", "Jon Favreau", "Sean Combs"],
    poster: ["#6b3fa0", "#1b0f3a"],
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
];

export function findTitle(slug: string) {
  return titles.find((t) => t.slug === slug);
}

export function searchTitles(query: string, format?: string) {
  const q = query.trim().toLowerCase();
  return titles.filter(
    (title) => (!q || title.name.toLowerCase().includes(q)) && (!format || title.formats.includes(format as Format)),
  );
}
