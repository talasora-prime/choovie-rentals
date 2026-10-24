import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ComingSoonCatalog, ComingSoonFailure } from "@/components/coming-soon/ComingSoonCatalog";
import { COMING_SOON_PAGE_SIZE, comingSoonPath, parseComingSoonQuery, requestedComingSoonPath } from "@/lib/coming-soon";
import { CatalogError, findTitles } from "@/lib/search";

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
  const raw = await searchParams;
  const query = parseComingSoonQuery(raw);
  const canonical = comingSoonPath(query);
  if (requestedComingSoonPath(raw) !== canonical) redirect(canonical);
  try {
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
  } catch (err) {
    if (err instanceof CatalogError) return <ComingSoonFailure query={query} failure={{ code: err.code, message: err.message }} />;
    throw err;
  }
}
