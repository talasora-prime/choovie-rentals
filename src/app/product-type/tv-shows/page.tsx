import type { Metadata } from "next";
import { ShowsCatalog, ShowsFailure } from "@/components/shows/ShowsCatalog";
import { CatalogError, findTitles } from "@/lib/search";
import { SHOWS_PAGE_SIZE, decadeYear, expandShowGenres, parseShowsQuery, showsSearchYear } from "@/lib/shows";

export const metadata: Metadata = { title: "Shows" };

export default async function Shows({
  searchParams,
}: {
  searchParams: Promise<{
    s?: string | string[];
    format?: string | string[];
    genre?: string | string[];
    rating?: string | string[];
    decade?: string | string[];
    year?: string | string[];
    page?: string | string[];
    orderby?: string | string[];
  }>;
}) {
  const query = parseShowsQuery(await searchParams);
  const year = query.decades.length ? decadeYear(query.decades) : showsSearchYear(query.year);
  try {
    const { items, total } = await findTitles(query.s, query.formats[0], SHOWS_PAGE_SIZE, undefined, "shows", {
      formats: query.formats,
      genres: expandShowGenres(query.genres),
      ratings: query.ratings,
      year,
      orderby: query.orderby,
      page: query.page,
      pageSize: SHOWS_PAGE_SIZE,
    });
    return <ShowsCatalog query={query} items={items} total={total} />;
  } catch (err) {
    if (!(err instanceof CatalogError)) throw err;
    return <ShowsFailure query={query} failure={{ code: err.code, message: err.message }} />;
  }
}
