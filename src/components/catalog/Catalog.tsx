import { listTitles } from "@/lib/catalog/queries";
import type { CatalogQuery, CatalogSection } from "@/lib/catalog/types";
import { parseCatalogQuery, type RawSearchParams } from "@/lib/catalog/url";
import { COMING_SOON, MOVIES, SEARCH, SHOWS } from "@/components/site/nav";
import { Browser } from "./Browser";
import { NoResults } from "./NoResults";
import { Pages } from "./Pages";
import { ByMonth, PosterGrid, Seasons, TitleList } from "./Results";
import type { View } from "./state";
import "./catalog.css";

const PAGES: Record<CatalogSection | "all", { path: string; title: string; noun: string }> = {
  movies: { path: MOVIES, title: "Movies", noun: "movie" },
  shows: { path: SHOWS, title: "Shows", noun: "disc" },
  "coming-soon": { path: COMING_SOON, title: "Coming soon", noun: "title" },
  all: { path: SEARCH, title: "Search results", noun: "title" },
};

/** Movies, shows, coming soon and search are one list with different questions. */
export async function Catalog({ section, searchParams }: { section: CatalogSection | "all"; searchParams: Promise<RawSearchParams> }) {
  const params = await searchParams;
  const query = parseCatalogQuery(section, params);
  // A season should not be cut in two by a page break more often than needed.
  if (section === "shows") query.pageSize = 96;
  const view: View = params.view === "list" ? "list" : "grid";
  const { path, title, noun } = PAGES[section];
  const { items, total, page, pageCount, facets } = await listTitles(query);
  return (
    <Browser path={path} title={title} noun={noun} query={{ ...query, page }} view={view} total={total} facets={facets}>
      {total === 0 ? <NoResults query={query} path={path} view={view} /> : <Results query={query} view={view} items={items} />}
      <Pages path={path} query={query} view={view} page={page} pageCount={pageCount} />
    </Browser>
  );
}

function Results({ query, view, items }: { query: CatalogQuery; view: View; items: Awaited<ReturnType<typeof listTitles>>["items"] }) {
  if (view === "list") return <TitleList titles={items} />;
  if (query.section === "shows") return <Seasons titles={items} format={query.formats[0]} />;
  if (query.section === "coming-soon" && query.sort === "release") return <ByMonth titles={items} />;
  return <PosterGrid titles={items} heading="h2" />;
}
