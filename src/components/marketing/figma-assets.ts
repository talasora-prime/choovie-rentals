/** Local Figma artwork. Paths only — never a transient Figma URL. */

export const HERO_IMAGE = "/figma/hero.webp";

export const CHOOVIE_LOGO = "/figma/choovie-logo.png";

export const FAQ_ACCOUNT_CONTROLS = "/figma/faq/account-controls.webp";

export const FAQ_ACCOUNT_DATES = "/figma/faq/account-dates.webp";

export type FeaturedMovie = {
  readonly title: string;
  readonly src: string;
};

export type FeaturedShow = {
  readonly title: string;
  readonly src: string;
  readonly subtitle?: string;
};

/** Homepage featured movies, in Figma order. Each src is that title's crop. */
export const FEATURED_MOVIES: readonly FeaturedMovie[] = [
  { title: "Project Hail Mary", src: "/figma/posters/project-hail-mary.webp" },
  { title: "Hoppers", src: "/figma/posters/hoppers.webp" },
  { title: "Avatar: Fire and Ash", src: "/figma/posters/avatar-fire-and-ash.webp" },
  { title: "Zootopia 2", src: "/figma/posters/zootopia-2.webp" },
  { title: "Predator: Badlands", src: "/figma/posters/predator-badlands.webp" },
  { title: "Wicked: For Good", src: "/figma/posters/wicked-for-good.webp" },
  {
    title: "The SpongeBob Movie: Search for SquarePants",
    src: "/figma/posters/spongebob-search-for-squarepants.webp",
  },
  { title: "Now You See Me: Now You Don’t", src: "/figma/posters/now-you-see-me-now-you-dont.webp" },
  { title: "TRON: Ares", src: "/figma/posters/tron-ares.webp" },
  { title: "One Battle After Another", src: "/figma/posters/one-battle-after-another.webp" },
  { title: "The Fantastic Four: First Steps", src: "/figma/posters/fantastic-four-first-steps.webp" },
  {
    title: "Mission: Impossible – The Final Reckoning",
    src: "/figma/posters/mission-impossible-final-reckoning.webp",
  },
];

/** Homepage featured shows, in Figma order. Subtitle is the season line. */
export const FEATURED_SHOWS: readonly FeaturedShow[] = [
  { title: "Fallout", subtitle: "Season 2", src: "/figma/shows/fallout.webp" },
  { title: "Cobra Kai", subtitle: "The final season", src: "/figma/shows/cobra-kai.webp" },
  { title: "IT: Welcome to Derry", subtitle: "Season 1", src: "/figma/shows/it-welcome-to-derry.webp" },
  { title: "Downton Abbey", subtitle: "The Grand Finale", src: "/figma/shows/downton-abbey.webp" },
  {
    title: "Curb Your Enthusiasm",
    subtitle: "The complete series",
    src: "/figma/shows/curb-your-enthusiasm.webp",
  },
  { title: "The Girlfriend", subtitle: "Season 1", src: "/figma/shows/the-girlfriend.webp" },
  { title: "The Last of Us", subtitle: "Season 2", src: "/figma/shows/the-last-of-us.webp" },
  { title: "The Mandalorian", subtitle: "Season 3", src: "/figma/shows/the-mandalorian.webp" },
];

type PosterAsset = {
  readonly title: string;
  readonly src: string;
  /** Release year printed on the source frame. Omit when the export does not verify one. */
  readonly year?: number;
};

const POSTERS: readonly PosterAsset[] = [
  ...FEATURED_MOVIES,
  ...FEATURED_SHOWS,
  // Detail frame 1711:43221 / title "Made (2001)" — not the sample catalog's 2026 placeholder.
  { title: "Made", year: 2001, src: "/figma/posters/made.webp" },
  { title: "Johnny Mnemonic", src: "/figma/posters/johnny-mnemonic.webp" },
  { title: "A Brighter Summer Day", src: "/figma/posters/a-brighter-summer-day.webp" },
  { title: "Made", year: 2026, src: "/catalog/posters/made-2026.webp" },
  { title: "Night Harbor", year: 2025, src: "/catalog/posters/night-harbor.webp" },
  { title: "Paper Moons", year: 2024, src: "/catalog/posters/paper-moons.webp" },
  { title: "The Long Field", year: 2023, src: "/catalog/posters/the-long-field.webp" },
  { title: "Signal", year: 2026, src: "/catalog/posters/signal.webp" },
  { title: "Glasshouse", year: 2022, src: "/catalog/posters/glasshouse.webp" },
];

function normalizeTitle(name: string) {
  return name
    .normalize("NFKC")
    .replace(/[’‘]/g, "'")
    .replace(/[–—]/g, "-")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

const BY_TITLE: Record<string, PosterAsset[]> = {};
for (const poster of POSTERS) {
  const key = normalizeTitle(poster.title);
  BY_TITLE[key] ??= [];
  BY_TITLE[key].push(poster);
}

/**
 * Exact normalized title match only. No fuzzy or unrelated poster.
 * A positive year rejects the crop when the mapping records a different verified year.
 * Name-only callers, and titles with no verified year, still match on the normalized name.
 */
export function posterForTitle(name: string, year?: number): string | undefined {
  if (typeof name !== "string") return undefined;
  const matches = BY_TITLE[normalizeTitle(name)];
  if (!matches?.length) return undefined;
  if (typeof year === "number" && year > 0) {
    const exactYear = matches.find((poster) => poster.year === year);
    if (exactYear) return exactYear.src;
    const verified = matches.find((poster) => poster.year !== undefined);
    if (verified && verified.year !== year) return undefined;
  }
  return matches[0]?.src;
}
