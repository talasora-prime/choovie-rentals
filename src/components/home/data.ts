import { groupSeasons } from "@/components/catalog/group-seasons";
import { listTitles, shelf } from "@/lib/catalog/queries";
import type { TitleCard } from "@/lib/catalog/types";
import { parseCatalogQuery } from "@/lib/catalog/url";
import { remember } from "@/lib/catalog/cache";

export type Decade = { year: number; count: number; titles: TitleCard[] };
export type Home = {
  hero: TitleCard[];
  /** Exactly one box: 12 discs. Empty when the catalog is too small. */
  box: TitleCard[];
  uhd: TitleCard[];
  decades: Decade[];
  sets: ReturnType<typeof groupSeasons>;
  soon: TitleCard[];
};

const PER_DECADE = 8;

/** The home page is the same for everyone, so its lists are read once a minute. Synopses only where they are shown. */
export const readHome = () => remember("home", 60, load);

async function load(): Promise<Home> {
  const [movies, uhd, shows, soon, all] = await Promise.all([
    shelf({ section: "movies", sort: "popular", limit: 400 }),
    listTitles({ ...parseCatalogQuery("movies", { format: "4k" }), pageSize: 9 }),
    listTitles({ ...parseCatalogQuery("shows", {}), pageSize: 96 }),
    shelf({ section: "coming-soon", sort: "release", limit: 6 }),
    listTitles({ ...parseCatalogQuery("movies", {}), pageSize: 1 }),
  ]);
  const decades = all.facets.decades
    .map(({ value, count }) => ({ year: Number(value), count, titles: movies.filter((title) => title.year !== null && Math.floor(title.year / 10) * 10 === Number(value)).slice(0, PER_DECADE) }))
    .filter((decade) => decade.titles.length > 0);
  return {
    hero: movies.slice(0, 26),
    box: movies.length >= 12 ? movies.slice(0, 12) : [],
    uhd: uhd.items,
    decades,
    sets: groupSeasons(shows.items).filter((set) => set.discs.length > 1).slice(0, 6),
    soon,
  };
}
