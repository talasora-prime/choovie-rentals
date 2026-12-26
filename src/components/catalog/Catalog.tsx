import type { ComponentType } from "react";
import { listTitles } from "@/lib/catalog/queries";
import type { CatalogQuery, CatalogSection, DiscFormat, TitleCard } from "@/lib/catalog/types";
import { parseCatalogQuery, type RawSearchParams } from "@/lib/catalog/url";
import { COMING_SOON, MOVIES, SEARCH, SHOWS } from "@/components/site/nav";
import { Browser } from "./Browser";
import { NoResults } from "./NoResults";
import { Pages } from "./Pages";
import { ByMonth, PosterGrid, TitleList } from "./Results";
import type { View } from "./state";
import "./catalog.css";

const PAGES: Record<CatalogSection | "all", { path: string; title: string; noun: string }> = {
  movies: { path: MOVIES, title: "Movies", noun: "movie" },
  shows: { path: SHOWS, title: "Shows", noun: "disc" },
  "coming-soon": { path: COMING_SOON, title: "Coming soon", noun: "title" },
  all: { path: SEARCH, title: "Search results", noun: "title" },
};

type Items = ComponentType<{ titles: TitleCard[]; /** The one the list is filtered on. */ format?: DiscFormat }>;

/** Movies, shows, coming soon and search are one list with different questions. `grid` is for a page with its own look: the others then don't load its script. */
export async function Catalog({ section, searchParams, grid }: { section: CatalogSection | "all"; searchParams: Promise<RawSearchParams>; grid?: Items }) {
  const params = await searchParams;
  const query = parseCatalogQuery(section, params);
  // A season should not be cut in two by a page break more often than needed.
  if (section === "shows") query.pageSize = 96;
  const view: View = params.view === "list" ? "list" : "grid";
  const { path, title, noun } = PAGES[section];
  const { items, total, page, pageCount, facets } = await listTitles(query);
  return (
    <Browser path={path} title={title} noun={noun} query={{ ...query, page }} view={view} total={total} facets={facets}>
      {total === 0 ? <NoResults query={query} path={path} view={view} /> : <Results query={query} view={view} items={items} grid={grid} />}
      <Pages path={path} query={query} view={view} page={page} pageCount={pageCount} />
    </Browser>
  );
}

function Results({ query, view, items, grid: Grid }: { query: CatalogQuery; view: View; items: TitleCard[]; grid?: Items }) {
  if (view === "list") return <TitleList titles={items} />;
  if (Grid) return <Grid titles={items} format={query.formats[0]} />;
  if (query.section === "coming-soon" && query.sort === "release") return <ByMonth titles={items} />;
  return <PosterGrid titles={items} heading="h2" />;
}
