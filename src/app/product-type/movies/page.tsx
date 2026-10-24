import type { Metadata } from "next";
import { MovieBrowser } from "@/components/catalog/MovieBrowser";
import { readMovieQuery } from "@/components/catalog/browse";
import { findTitles } from "@/lib/search";

export const metadata: Metadata = { title: "Movies" };

type Search = {
  s?: string | string[];
  format?: string | string[];
  genre?: string | string[];
  rating?: string | string[];
  from?: string | string[];
  to?: string | string[];
  sort?: string | string[];
  view?: string | string[];
};

export default async function Movies({ searchParams }: { searchParams: Promise<Search> }) {
  const raw = await searchParams;
  const query = readMovieQuery(raw);
  const { items, total } = await findTitles(query.s, query.format || undefined);
  return <MovieBrowser items={items} total={total} query={query} />;
}
