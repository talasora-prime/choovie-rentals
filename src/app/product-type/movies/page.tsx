import type { Metadata } from "next";
import { MovieBrowser } from "@/components/catalog/MovieBrowser";
import { readMovieQuery } from "@/components/catalog/browse";
import { findTitles } from "@/lib/search";

export const metadata: Metadata = { title: "Movies" };

export default async function Movies({ searchParams }: { searchParams: Promise<Parameters<typeof readMovieQuery>[0]> }) {
  const query = readMovieQuery(await searchParams);
  const { items, total } = await findTitles(query.s, query.format || undefined, 250, undefined, "movies", {
    genres: query.genres,
    ratings: query.ratings,
    from: query.from,
    to: query.to,
    orderby: query.orderby,
  });
  return <MovieBrowser items={items} total={total} query={query} />;
}
