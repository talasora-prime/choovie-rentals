import type { Metadata } from "next";
import Link from "next/link";
import { TitleCard } from "@/components/TitleCard";
import { SORTS, pageCount, sortLabel, visiblePages } from "@/lib/coming-soon";
import { CatalogError, findTitles } from "@/lib/search";
import {
  SHOW_FORMATS,
  SHOW_RATINGS,
  SHOWS_DEFAULT_YEAR,
  SHOWS_PAGE_SIZE,
  parseShowsQuery,
  showsPath,
  showsSearchYear,
  type ShowsQuery,
} from "@/lib/shows";

export const metadata: Metadata = { title: "Shows" };

function chip(active: boolean) {
  return active
    ? "rounded-[var(--radius-btn)] border border-gold px-3 py-1.5 text-white"
    : "rounded-[var(--radius-btn)] border border-line px-3 py-1.5 text-muted hover:text-white";
}

function ShowsPager({ query, total }: { query: ShowsQuery; total: number }) {
  const count = pageCount(total, SHOWS_PAGE_SIZE);
  if (count < 2) return null;
  const pages = visiblePages(query.page, count);
  return (
    <nav aria-label="Pages" className="mt-8 flex flex-wrap items-center gap-2 text-sm">
      {query.page > 1 ? (
        <Link href={showsPath(query, { page: query.page - 1 })} className={chip(false)}>
          Previous
        </Link>
      ) : (
        <span className="px-3 py-1.5 text-muted">Previous</span>
      )}
      {pages.map((page, index) =>
        page === "…" ? (
          <span key={`gap-${index}`} className="px-1 text-muted">
            …
          </span>
        ) : (
          <Link key={page} href={showsPath(query, { page })} className={chip(page === query.page)} aria-current={page === query.page ? "page" : undefined}>
            {page}
          </Link>
        ),
      )}
      {query.page < count ? (
        <Link href={showsPath(query, { page: query.page + 1 })} className={chip(false)}>
          Next
        </Link>
      ) : (
        <span className="px-3 py-1.5 text-muted">Next</span>
      )}
    </nav>
  );
}

export default async function Shows({
  searchParams,
}: {
  searchParams: Promise<{
    s?: string | string[];
    format?: string | string[];
    rating?: string | string[];
    year?: string | string[];
    page?: string | string[];
    orderby?: string | string[];
  }>;
}) {
  const query = parseShowsQuery(await searchParams);
  let items: Awaited<ReturnType<typeof findTitles>>["items"] = [];
  let total = 0;
  let failure = "";
  try {
    const result = await findTitles(query.s, query.format || undefined, SHOWS_PAGE_SIZE, undefined, "shows", {
      ratings: query.rating ? [query.rating] : undefined,
      year: showsSearchYear(query.year),
      orderby: query.orderby,
      page: query.page,
      pageSize: SHOWS_PAGE_SIZE,
    });
    items = result.items;
    total = result.total;
  } catch (err) {
    if (!(err instanceof CatalogError)) throw err;
    failure = err.message;
  }

  return (
    <section className="shell grid gap-8 py-10 lg:grid-cols-[220px_minmax(0,1fr)] lg:gap-10 lg:py-12">
      <aside className="flex flex-wrap items-center gap-2 text-sm lg:grid lg:content-start lg:gap-3">
        <h2 className="w-full font-semibold text-gold">Format</h2>
        <Link href={showsPath(query, { format: "", page: 1 })} className={chip(!query.format)}>
          All formats
        </Link>
        {SHOW_FORMATS.map((format) => (
          <Link key={format} href={showsPath(query, { format, page: 1 })} className={chip(query.format === format)}>
            {format}
          </Link>
        ))}
        <h2 className="mt-4 w-full font-semibold text-gold">Rating</h2>
        <Link href={showsPath(query, { rating: "", page: 1 })} className={chip(!query.rating)}>
          All ratings
        </Link>
        {SHOW_RATINGS.map((rating) => (
          <Link key={rating} href={showsPath(query, { rating, page: 1 })} className={chip(query.rating === rating)}>
            {rating}
          </Link>
        ))}
        <h2 className="mt-4 w-full font-semibold text-gold">Sort</h2>
        {SORTS.map((sort) => (
          <Link key={sort.id} href={showsPath(query, { orderby: sort.id, page: 1 })} className={chip(query.orderby === sort.id)}>
            {sort.label}
          </Link>
        ))}
        <h2 className="mt-4 w-full font-semibold text-gold">Year</h2>
        <form action="/product-type/tv-shows" className="grid w-full gap-2">
          {query.s ? <input type="hidden" name="s" value={query.s} /> : null}
          {query.format ? <input type="hidden" name="format" value={query.format} /> : null}
          {query.rating ? <input type="hidden" name="rating" value={query.rating} /> : null}
          {query.orderby !== "newest" ? <input type="hidden" name="orderby" value={query.orderby} /> : null}
          <input
            name="year"
            defaultValue={query.year || SHOWS_DEFAULT_YEAR}
            aria-label="Release year range"
            className="h-9 w-full rounded-[var(--radius-btn)] border border-line bg-night px-2 text-sm text-white"
          />
          <button type="submit" className="btn w-full justify-center">
            Apply year
          </button>
        </form>
      </aside>
      <div className="min-w-0">
        <h1 className="text-3xl font-bold">Shows</h1>
        <p className="mt-2 text-sm text-muted">
          {failure ? "The catalog did not respond." : `${total} ${total === 1 ? "disc" : "discs"}`}
          {!failure && query.s ? ` for "${query.s}"` : ""}
          {!failure && query.orderby !== "newest" ? ` · ${sortLabel(query.orderby)}` : ""}
        </p>
        {failure ? (
          <p role="alert" className="mt-6 text-muted">
            {failure}
          </p>
        ) : (
          <>
            <div className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-3 sm:gap-6 lg:grid-cols-4">
              {items.map((title) => (
                <TitleCard key={title.slug} title={title} />
              ))}
            </div>
            {items.length === 0 && total > 0 ? (
              <p className="mt-6 text-muted">
                No discs on this page. <Link href={showsPath(query, { page: 1 })} className="text-gold">First page</Link>
              </p>
            ) : null}
            {items.length === 0 && total === 0 ? <p className="mt-6 text-muted">No titles match. Try another search, format, or rating.</p> : null}
            <ShowsPager query={query} total={total} />
          </>
        )}
      </div>
    </section>
  );
}
