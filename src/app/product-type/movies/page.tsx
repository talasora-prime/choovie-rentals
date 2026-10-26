import type { Metadata } from "next";
import { MovieBrowser } from "@/components/catalog/MovieBrowser";
import { readMovieQuery } from "@/components/catalog/browse";
import { findTitles } from "@/lib/search";

export const metadata: Metadata = { title: "Movies" };

export default async function Movies({ searchParams }: { searchParams: Promise<Parameters<typeof readMovieQuery>[0]> }) {
  const query = readMovieQuery(await searchParams);
  // A search covers movies and shows. The unfiltered page stays movies.
  const { items, total } = await findTitles(query.s, query.format || undefined, 250, undefined, query.s.trim() ? "catalog" : "movies", {
    genres: query.genres,
    ratings: query.ratings,
    year: query.from || query.to ? `${query.from || "1908"}-${query.to || "2026"}` : undefined,
    orderby: query.orderby,
  });
  return <MovieBrowser items={items} total={total} query={query} />;
}
