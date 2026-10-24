import type { Metadata } from "next";
import { MovieBrowser } from "@/components/catalog/MovieBrowser";
import { readMovieQuery } from "@/components/catalog/browse";
import { findTitles } from "@/lib/search";

export const metadata: Metadata = { title: "Movies" };

type Search = Parameters<typeof readMovieQuery>[0];

export default async function Movies({ searchParams }: { searchParams: Promise<Search> }) {
  const query = readMovieQuery(await searchParams);
  const { items, total } = await findTitles(query.s, query.format || undefined);
  return <MovieBrowser items={items} total={total} query={query} />;
}
