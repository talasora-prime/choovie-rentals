import type { Metadata } from "next";
import { ComingSoonCatalog } from "@/components/coming-soon/ComingSoonCatalog";
import { COMING_SOON_PAGE_SIZE, parseComingSoonQuery } from "@/lib/coming-soon";
import { findTitles } from "@/lib/search";

export const metadata: Metadata = { title: "Coming Soon" };

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{
    s?: string | string[];
    format?: string | string[];
    genre?: string | string[];
    rating?: string | string[];
    year?: string | string[];
    view?: string | string[];
    page?: string | string[];
    orderby?: string | string[];
  }>;
}) {
  const query = parseComingSoonQuery(await searchParams);
  const { items, total } = await findTitles(query.s, query.formats[0], 250, undefined, "coming-soon", {
    formats: query.formats,
    genres: query.genres,
    ratings: query.ratings,
    year: query.year,
    orderby: query.orderby,
    page: query.page,
    pageSize: COMING_SOON_PAGE_SIZE,
  });
  return <ComingSoonCatalog query={query} items={items} total={total} />;
}
