// A small sample catalog so every page renders before the database is wired in.
// The Movies catalog card swaps these for Postgres and Typesense. Titles are placeholders.
import { featuredMovies } from "./featured-movies";

export type Format = "4K UHD" | "Blu-Ray" | "Blu-Ray + Blu-Ray 3D" | "DVD";

/** Show filters that are not cart formats and not values of the disc enum. */
export const CATALOG_ONLY_FORMATS = ["SD on Blu-Ray"] as const;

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
  /** Filter labels such as SD on Blu-Ray. Omitted from the cart and from disc rows. */
  catalogFormats?: string[];
  sound?: string;
  boutique?: string;
  director?: string;
  cast?: string[];
  /** Poster stand-in: two colours for a gradient until real posters are stored. */
  poster: [string, string];
  /** Supplied demo catalog date, YYYY-MM-DD. Not the film's release date. */
  catalogDate?: string;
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

function showDisc(input: {
  slug: string;
  name: string;
  year: number;
  rating: string;
  synopsis: string;
  poster: [string, string];
  genres?: string[];
  formats?: Format[];
  catalogFormats?: string[];
  runtime?: string;
  related?: string[];
}): Title {
  return {
    slug: input.slug,
    name: input.name,
    kind: "show",
    year: input.year,
    synopsis: input.synopsis,
    rating: input.rating,
    runtime: input.runtime ?? "",
    genres: input.genres ?? ["Drama"],
    formats: input.formats ?? [],
    catalogFormats: input.catalogFormats,
    poster: input.poster,
    related: input.related,
  };
}

// Sample discs, including bonus discs. A blank runtime is a disc the reference grid does not time.
const showDiscs: Title[] = [
  showDisc({
    slug: "after-hours-unit-s4-d1",
    name: "After Hours Unit - Season 4 - Disc 1",
    year: 2026,
    rating: "TV-MA",
    synopsis: "The night desk opens a case that the day shift already closed.",
    genres: ["Crime", "Drama"],
    formats: ["4K UHD"],
    poster: ["#3a1d6e", "#100818"],
    related: ["after-hours-unit-s4-d2"],
  }),
  showDisc({
    slug: "after-hours-unit-s4-d2",
    name: "After Hours Unit - Season 4 - Disc 2",
    year: 2026,
    rating: "TV-MA",
    runtime: "58m",
    synopsis: "A second disc of the night desk's fourth season.",
    genres: ["Crime", "Drama"],
    formats: ["Blu-Ray + Blu-Ray 3D"],
    poster: ["#2a1458", "#0c0618"],
    related: ["after-hours-unit-s4-d1"],
  }),
  showDisc({
    slug: "northline-s2-d1",
    name: "Northline - Season 2 - Disc 1",
    year: 2025,
    rating: "TV-14",
    synopsis: "A coastal town starts the season with a missing ferry and a quiet witness.",
    genres: ["Drama", "Mystery"],
    formats: ["4K UHD", "Blu-Ray"],
    poster: ["#1a4a62", "#071018"],
    related: ["northline-s2-d2", "northline-s2-d4-bonus"],
  }),
  showDisc({
    slug: "northline-s2-d2",
    name: "Northline - Season 2 - Disc 2",
    year: 2025,
    rating: "TV-14",
    runtime: "46m",
    synopsis: "The ferry case moves inland.",
    genres: ["Drama", "Mystery"],
    formats: ["Blu-Ray"],
    poster: ["#164258", "#08141c"],
    related: ["northline-s2-d1", "northline-s2-d3"],
  }),
  showDisc({
    slug: "northline-s2-d3",
    name: "Northline - Season 2 - Disc 3",
    year: 2025,
    rating: "TV-14",
    synopsis: "A third disc of the second season, with no listed runtime.",
    genres: ["Drama", "Mystery"],
    formats: ["Blu-Ray"],
    poster: ["#12384c", "#070f16"],
    related: ["northline-s2-d2", "northline-s2-d4-bonus"],
  }),
  showDisc({
    slug: "northline-s2-d4-bonus",
    name: "Northline - Season 2 - Disc 4 (Bonus Features)",
    year: 2025,
    rating: "TV-14",
    synopsis: "Interviews and deleted scenes from the second season. This bonus disc has no runtime.",
    genres: ["Drama", "Mystery"],
    formats: ["4K UHD"],
    poster: ["#0e3044", "#050c12"],
    related: ["northline-s2-d1", "northline-s2-d3"],
  }),
  showDisc({
    slug: "northline-s1-d1",
    name: "Northline - Season 1 - Disc 1",
    year: 2024,
    rating: "TV-MA",
    runtime: "51m",
    synopsis: "The first season starts on the harbor road.",
    genres: ["Drama", "Mystery"],
    formats: ["Blu-Ray"],
    poster: ["#1b3a4a", "#0a1014"],
    related: ["northline-s1-d2", "northline-s1-d3-bonus"],
  }),
  showDisc({
    slug: "northline-s1-d2",
    name: "Northline - Season 1 - Disc 2",
    year: 2024,
    rating: "TV-MA",
    synopsis: "The second disc of the first season. Runtime is not listed.",
    genres: ["Drama", "Mystery"],
    formats: ["Blu-Ray"],
    poster: ["#163240", "#080e12"],
    related: ["northline-s1-d1", "northline-s1-d3-bonus"],
  }),
  showDisc({
    slug: "northline-s1-d3-bonus",
    name: "Northline - Season 1 - Disc 3 (Bonus Features)",
    year: 2024,
    rating: "TV-14",
    synopsis: "Bonus features for the first season.",
    genres: ["Drama"],
    formats: ["DVD"],
    poster: ["#243038", "#0c1014"],
    related: ["northline-s1-d1"],
  }),
  showDisc({
    slug: "glass-orchard-s1-d1",
    name: "Glass Orchard - Season 1 - Disc 1",
    year: 2023,
    rating: "TV-MA",
    synopsis: "A family orchard keeps a ledger the county has never seen.",
    genres: ["Drama", "Thriller"],
    formats: ["Blu-Ray"],
    poster: ["#4a2030", "#14080c"],
    related: ["glass-orchard-s1-d2-bonus"],
  }),
  showDisc({
    slug: "glass-orchard-s1-d2-bonus",
    name: "Glass Orchard - Season 1 - Disc 2 (Bonus Features)",
    year: 2023,
    rating: "TV-MA",
    synopsis: "A bonus disc sold as SD on Blu-Ray. It has no listed runtime.",
    genres: ["Drama"],
    catalogFormats: ["SD on Blu-Ray"],
    poster: ["#3a1828", "#10060c"],
    related: ["glass-orchard-s1-d1"],
  }),
  showDisc({
    slug: "paper-static-s3-d1",
    name: "Paper Static - Season 3 - Disc 1",
    year: 2022,
    rating: "TV-MA",
    runtime: "44m",
    synopsis: "A late-night call-in show records one more season.",
    genres: ["Comedy", "Drama"],
    formats: ["DVD"],
    poster: ["#4a3a18", "#141006"],
    related: ["paper-static-s2-d1", "paper-static-s1-d1"],
  }),
  showDisc({
    slug: "paper-static-s2-d1",
    name: "Paper Static - Season 2 - Disc 1",
    year: 2021,
    rating: "TV-MA",
    synopsis: "The second season of the call-in show. Runtime is not listed.",
    genres: ["Comedy", "Drama"],
    formats: ["Blu-Ray"],
    poster: ["#3e3214", "#100e06"],
    related: ["paper-static-s3-d1", "paper-static-s1-d1"],
  }),
  showDisc({
    slug: "paper-static-s1-d1",
    name: "Paper Static - Season 1 - Disc 1",
    year: 2020,
    rating: "TV-MA",
    synopsis: "The first season. This disc has no listed runtime.",
    genres: ["Comedy"],
    formats: ["4K UHD"],
    poster: ["#322814", "#0e0c06"],
    related: ["paper-static-s2-d1"],
  }),
  showDisc({
    slug: "low-tide-club-s1-d1",
    name: "Low Tide Club - Season 1 - Disc 1",
    year: 2018,
    rating: "TV-PG",
    runtime: "22m",
    synopsis: "Four friends run a summer radio hour from a bait shop.",
    genres: ["Comedy", "Family"],
    formats: ["DVD"],
    poster: ["#1a4a3a", "#071410"],
  }),
  showDisc({
    slug: "scout-saturday-s2-d1",
    name: "Scout Saturday - Season 2 - Disc 1",
    year: 2006,
    rating: "TV-Y7",
    synopsis: "A weekend nature club. Runtime is not listed.",
    genres: ["Family", "Adventure"],
    formats: ["DVD"],
    poster: ["#2a4a18", "#0c1408"],
  }),
  showDisc({
    slug: "yard-birds-s1-d1",
    name: "Yard Birds - Season 1 - Disc 1",
    year: 1998,
    rating: "TV-G",
    synopsis: "A backyard bird count, told one disc at a time. No runtime is listed.",
    genres: ["Family"],
    formats: ["DVD"],
    poster: ["#3a4a28", "#101408"],
  }),
  showDisc({
    slug: "harbor-desk-s1-d1",
    name: "Harbor Desk - Season 1 - Disc 1",
    year: 1939,
    rating: "TV-MA",
    synopsis: "A restored early television drama. The disc has no listed runtime.",
    genres: ["Drama"],
    formats: ["Blu-Ray"],
    poster: ["#2a2a32", "#0c0c10"],
  }),
];

titles.push(...showDiscs);

export function listedFormats(title: Pick<Title, "formats" | "catalogFormats">) {
  return [...title.formats, ...(title.catalogFormats ?? [])];
}

export function findTitle(slug: string) {
  return titles.find((t) => t.slug === slug);
}

export function searchTitles(query: string, format?: string) {
  const q = query.trim().toLowerCase();
  return titles.filter(
    (title) => (!q || title.name.toLowerCase().includes(q)) && (!format || listedFormats(title).includes(format)),
  );
}
