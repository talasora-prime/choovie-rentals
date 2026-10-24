// A small sample catalog so every page renders before the database is wired in.
// The Movies catalog card swaps these for Postgres and Typesense. Titles are placeholders.
import { featuredMovies } from "./featured-movies";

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
  sound?: string;
  boutique?: string;
  director?: string;
  cast?: string[];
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
  /** Coming soon membership. Omitted and false stay in the Movies catalog. */
  comingSoon?: boolean;
  /** Calendar date `YYYY-MM-DD`, or null when the title has no listed date. */
  releaseDate?: string | null;
  related?: string[];
};

export const titles: Title[] = [...featuredMovies,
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
  {
    slug: "mutiny",
    name: "Mutiny",
    kind: "movie",
    year: 2026,
    synopsis: "Framed for his boss’s murder, Cole Reed boards a cargo ship to uncover the truth.",
    rating: "R",
    runtime: "1h 35m",
    genres: ["Action", "Thriller"],
    formats: ["4K UHD", "Blu-Ray"],
    poster: ["#1b3a5c", "#0b0826"],
    posterSrc: "/coming-soon/mutiny.png",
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
    runtime: "1h 26m",
    genres: ["Horror"],
    formats: ["4K UHD", "Blu-Ray"],
    poster: ["#204060", "#0b0826"],
    posterSrc: "/coming-soon/ice-cream-man.png",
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
    runtime: "1h 43m",
    genres: ["Adventure", "Comedy", "Family"],
    poster: ["#8a5a12", "#1a1008"],
    formats: ["4K UHD", "Blu-Ray"],
    posterSrc: "/coming-soon/coyote-vs-acme.png",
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
    runtime: "2h 8m",
    genres: ["Action", "Drama", "History"],
    formats: ["4K UHD", "Blu-Ray"],
    poster: ["#3a1020", "#0b0826"],
    posterSrc: "/coming-soon/the-uprising.png",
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
    runtime: "2h 10m",
    genres: ["Comedy", "Fantasy", "Romance"],
    formats: ["4K UHD", "Blu-Ray"],
    poster: ["#5a3048", "#140810"],
    posterSrc: "/coming-soon/practical-magic-2.png",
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
    runtime: "1h 30m",
    genres: ["Comedy", "Fantasy"],
    formats: ["4K UHD"],
    poster: ["#8a2a10", "#1a0a06"],
    posterSrc: "/coming-soon/little-nicky.png",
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
    runtime: "1h 41m",
    genres: ["Comedy"],
    formats: ["Blu-Ray"],
    poster: ["#1a4a88", "#0a1020"],
    posterSrc: "/coming-soon/funny-farm-spies-like-us.png",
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
    runtime: "1h 41m",
    genres: ["Action", "Crime", "Drama", "Western"],
    formats: ["Blu-Ray"],
    poster: ["#123a78", "#081018"],
    posterSrc: "/coming-soon/last-man-standing-the-last-boyscout.png",
    comingSoon: true,
    releaseDate: "2010-07-06",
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
