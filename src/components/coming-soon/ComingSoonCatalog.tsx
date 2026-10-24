"use client";

import Form from "next/form";
import Link from "next/link";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { TitleCard } from "@/components/TitleCard";
import type { Title } from "@/lib/catalog";
import {
  COMING_SOON_PAGE_SIZE,
  DEFAULT_YEAR,
  FORMAT_OPTIONS,
  GENRE_OPTIONS,
  GENRE_PREVIEW,
  RATING_OPTIONS,
  SORTS,
  clearFiltersHref,
  comingSoonPath,
  genreLabel,
  pageCount,
  showingLabel,
  sortLabel,
  visiblePages,
  type ComingSoonQuery,
} from "@/lib/coming-soon";
import type { CatalogFailureCode } from "@/lib/search";

/** Page-local 1440 frame: 1328px content, not the shared max-w-6xl shell. */
export const comingPageClass = "mx-auto w-[min(1328px,calc(100%-2rem))] py-10 sm:w-[min(1328px,calc(100%-3rem))] lg:py-12";

const comingColumnsClass = "mt-8 grid gap-8 lg:grid-cols-[minmax(0,224px)_minmax(0,1fr)]";

const comingCardGridClass =
  "mt-6 grid grid-cols-2 gap-4 lg:max-[1355px]:grid-cols-[repeat(4,minmax(0,1fr))] min-[1356px]:grid-cols-[repeat(4,minmax(0,246.5px))] min-[1356px]:gap-x-[22px] min-[1356px]:gap-y-[34px]";

const fieldClass = "h-9 w-full min-w-0 max-w-full rounded-[var(--radius-btn)] border border-white/15 bg-night px-2 text-sm text-white";

export const emptyComingSoonQuery: ComingSoonQuery = {
  s: "",
  formats: [],
  genres: [],
  ratings: [],
  year: "",
  view: "grid",
  page: 1,
  orderby: "newest",
};

export function ComingSoonIntro() {
  return (
    <header className="border-b border-white/15 pb-10 lg:grid lg:grid-cols-[400px_minmax(0,1fr)] lg:items-start lg:gap-11">
      <div>
        <span className="mb-2.5 block h-[3px] w-[42px] bg-gold" />
        <h1 className="text-4xl font-semibold tracking-tight sm:text-5xl lg:text-[58px] lg:leading-[63.8px] lg:tracking-[-2.8px]">Coming Soon</h1>
      </div>
      <p className="mt-4 max-w-[840px] text-[17px] leading-[29.25px] text-white/80 lg:mt-0">
        Discover what’s coming next to Choovie Rentals. Explore upcoming additions, revisit familiar favourites, and find your next movie night in 4k UHD or Blu-Ray.
      </p>
    </header>
  );
}

function HiddenFields({ query, omit = [] }: { query: ComingSoonQuery; omit?: Array<keyof ComingSoonQuery> }) {
  const skip = new Set(omit);
  return (
    <>
      {!skip.has("s") && query.s ? <input type="hidden" name="s" value={query.s} /> : null}
      {!skip.has("formats") && query.formats.map((format) => <input key={format} type="hidden" name="format" value={format} />)}
      {!skip.has("genres") && query.genres.map((genre) => <input key={genre} type="hidden" name="genre" value={genre} />)}
      {!skip.has("ratings") && query.ratings.map((rating) => <input key={rating} type="hidden" name="rating" value={rating} />)}
      {!skip.has("year") && query.year ? <input type="hidden" name="year" value={query.year} /> : null}
      {!skip.has("view") && query.view === "list" ? <input type="hidden" name="view" value="list" /> : null}
      {!skip.has("orderby") && query.orderby !== "newest" ? <input type="hidden" name="orderby" value={query.orderby} /> : null}
    </>
  );
}

function Group({
  title,
  open,
  onToggle,
  children,
}: {
  title: string;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <div className="border-b border-white/15 py-2">
      <button type="button" className="flex min-h-11 w-full items-center gap-3 text-left text-sm font-medium" aria-expanded={open} aria-controls={id} onClick={onToggle}>
        <span className="flex-1">{title}</span>
        <span className="text-xs text-gold" aria-hidden="true">
          {open ? "−" : "+"}
        </span>
      </button>
      <div id={id} className={open ? "pb-2" : "hidden"}>
        {children}
      </div>
    </div>
  );
}

function CheckOption({ name, value, checked, label }: { name: string; value: string; checked: boolean; label?: string }) {
  return (
    <label className="flex min-h-9 items-center gap-2 text-xs text-white/70">
      <input type="checkbox" name={name} value={value} defaultChecked={checked} className="size-3.5 rounded-[3px] border border-white/40 bg-transparent" />
      {label ?? value}
    </label>
  );
}

function FilterColumn({ query }: { query: ComingSoonQuery }) {
  const [formatOpen, setFormatOpen] = useState(true);
  const [genreOpen, setGenreOpen] = useState(true);
  const [ratingOpen, setRatingOpen] = useState(false);
  const [genreQuery, setGenreQuery] = useState("");
  const [genresExpanded, setGenresExpanded] = useState(query.genres.some((genre) => GENRE_OPTIONS.indexOf(genre as (typeof GENRE_OPTIONS)[number]) >= GENRE_PREVIEW));
  const formKey = JSON.stringify([query.s, query.formats, query.genres, query.ratings, query.year]);
  const needle = genreQuery.trim().toLowerCase();

  return (
    <Form key={formKey} action="/product-type/coming-soon" className="min-w-0 rounded-lg border border-line bg-panel p-4">
      <HiddenFields query={query} omit={["s", "formats", "genres", "ratings", "year", "page"]} />
      <div className="mb-3 grid justify-items-start gap-1">
        <h2 className="text-sm font-medium">Filters</h2>
        <Link href={clearFiltersHref(query)} className="text-sm text-gold hover:text-gold-soft">
          Clear all
        </Link>
      </div>
      <label className="mb-3 grid min-w-0 gap-1 text-xs text-muted" htmlFor="coming-soon-title-search">
        Search titles
        <input id="coming-soon-title-search" type="search" name="s" size={1} defaultValue={query.s} className={fieldClass} />
      </label>
      <Group title="Format" open={formatOpen} onToggle={() => setFormatOpen((open) => !open)}>
        {FORMAT_OPTIONS.map((format) => (
          <CheckOption key={format} name="format" value={format} checked={query.formats.includes(format)} />
        ))}
      </Group>
      <Group title="Video Genre" open={genreOpen} onToggle={() => setGenreOpen((open) => !open)}>
        <input
          type="search"
          value={genreQuery}
          onChange={(event) => setGenreQuery(event.target.value)}
          placeholder="Search genres"
          aria-label="Search genres"
          size={1}
          className="mb-1 h-9 w-full min-w-0 max-w-full rounded-[var(--radius-btn)] border border-white/15 bg-night px-2 text-xs text-white"
        />
        {genreQuery && (
          <button type="button" className="mb-1 text-xs font-medium text-gold" onClick={() => setGenreQuery("")}>
            Clear search
          </button>
        )}
        {GENRE_OPTIONS.map((genre, index) => {
          const matches = !needle || genre.toLowerCase().includes(needle);
          const selected = query.genres.includes(genre);
          const hidden = !selected && (!matches || (!genresExpanded && !needle && index >= GENRE_PREVIEW));
          return (
            <span key={genre} className={hidden ? "hidden" : "block"}>
              <CheckOption name="genre" value={genre} checked={query.genres.includes(genre)} />
            </span>
          );
        })}
        {!genresExpanded && !needle && (
          <button type="button" className="mt-1 text-sm font-medium text-gold" onClick={() => setGenresExpanded(true)}>
            See more
          </button>
        )}
      </Group>
      <Group title="MPAA Rating" open={ratingOpen} onToggle={() => setRatingOpen((open) => !open)}>
        {RATING_OPTIONS.map((rating) => (
          <CheckOption key={rating} name="rating" value={rating} checked={query.ratings.includes(rating)} />
        ))}
      </Group>
      <label className="mt-3 grid min-w-0 gap-2 text-sm font-medium" htmlFor="coming-soon-year">
        Release Year
        <input
          id="coming-soon-year"
          name="year"
          size={1}
          defaultValue={query.year || DEFAULT_YEAR}
          aria-label="Release year range"
          className="h-10 w-full min-w-0 bg-transparent text-sm font-medium text-gold outline-none"
        />
      </label>
      <button type="submit" className="btn mt-4 w-full justify-center">
        Apply filters
      </button>
      <p className="mt-3 text-xs text-muted">Browse upcoming titles by format, genre, rating and more.</p>
    </Form>
  );
}

function SortMenu({ query }: { query: ComingSoonQuery }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  function closeMenu(restoreFocus: boolean) {
    setOpen(false);
    if (restoreFocus) buttonRef.current?.focus();
  }
  useEffect(() => {
    if (!open) return;
    menuRef.current?.focus();
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") closeMenu(true);
    }
    function onPointer(event: MouseEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onPointer);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onPointer);
    };
  }, [open]);
  return (
    <div className="relative" ref={rootRef}>
      <button
        ref={buttonRef}
        type="button"
        className="flex h-11 w-full min-w-0 max-w-60 items-center justify-center rounded-[var(--radius-btn)] border border-line bg-navy px-4 text-sm font-medium sm:w-60"
        aria-expanded={open}
        aria-haspopup="menu"
        aria-controls="coming-soon-sort"
        onClick={() => setOpen((value) => !value)}
      >
        {sortLabel(query.orderby)}
      </button>
      {open && (
        <div
          ref={menuRef}
          id="coming-soon-sort"
          role="menu"
          tabIndex={-1}
          aria-label="Sort movies"
          className="absolute right-0 z-20 mt-2 w-[min(280px,calc(100vw-2rem))] rounded-lg border-[1.5px] border-gold bg-navy p-3 shadow-[0_10px_14px_rgb(0_0_0/0.6)] outline-none motion-safe:transition motion-safe:duration-150 motion-reduce:transition-none"
        >
          <div className="flex items-center justify-between">
            <p className="font-semibold text-gold">Sort movies</p>
            <button type="button" aria-label="Close sort menu" className="grid size-11 place-items-center text-2xl leading-none" onClick={() => closeMenu(true)}>
              ×
            </button>
          </div>
          {SORTS.map((sort) => {
            const selected = sort.id === query.orderby;
            return (
              <Link
                key={sort.id}
                role="menuitemradio"
                aria-checked={selected}
                href={comingSoonPath(query, { orderby: sort.id, page: 1 })}
                className="mt-2 flex h-11 items-center rounded-[var(--radius-btn)] border border-white/15 px-4 text-sm"
                onClick={() => closeMenu(false)}
              >
                <span className="flex-1">{sort.label}</span>
                {selected && <span className="text-gold">✓</span>}
              </Link>
            );
          })}
          <p className="mt-3 text-xs leading-5 text-muted">Titles without a listed date appear last.</p>
        </div>
      )}
    </div>
  );
}

function viewClass(selected: boolean) {
  return `grid size-11 place-items-center rounded bg-navy ${selected ? "border-2 border-gold" : "border border-line"}`;
}

function ViewToggle({ query }: { query: ComingSoonQuery }) {
  return (
    <div className="flex gap-2">
      <Link href={comingSoonPath(query, { view: "grid" })} aria-label="Grid view" aria-pressed={query.view === "grid"} className={viewClass(query.view === "grid")}>
        <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
          <path fill="currentColor" d="M2 2h7v7H2V2zm9 0h7v7h-7V2zM2 11h7v7H2v-7zm9 0h7v7h-7v-7z" />
        </svg>
      </Link>
      <Link href={comingSoonPath(query, { view: "list" })} aria-label="List view" aria-pressed={query.view === "list"} className={viewClass(query.view === "list")}>
        <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
          <path fill="currentColor" d="M2 3h16v3H2V3zm0 5.5h16v3H2v-3zM2 14h16v3H2v-3z" />
        </svg>
      </Link>
    </div>
  );
}

function pageClass(current: boolean) {
  return `grid size-11 place-items-center rounded-[var(--radius-btn)] border text-xs ${current ? "border-gold bg-gold text-white" : "border-white/15 bg-navy text-white"}`;
}

function ResultsToolbar({ query }: { query: ComingSoonQuery }) {
  return (
    <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
      <p className="text-base">{genreLabel(query.genres)}</p>
      <div className="flex flex-wrap items-center gap-3">
        <SortMenu query={query} />
        <ViewToggle query={query} />
      </div>
    </div>
  );
}

function PaginationBar({ query, total }: { query: ComingSoonQuery; total: number }) {
  const count = pageCount(total);
  const pages = visiblePages(Math.min(query.page, count), count);
  const link = (page: number) => comingSoonPath(query, { page });
  return (
    <nav aria-label="Pagination" className="grid gap-3">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-2">
          {query.page <= 1 ? (
            <span aria-disabled="true" className="grid h-11 w-[88px] place-items-center rounded-[var(--radius-btn)] border border-white/15 text-xs text-white/45">
              Previous
            </span>
          ) : (
            <Link href={link(query.page - 1)} className="grid h-11 w-[88px] place-items-center rounded-[var(--radius-btn)] border border-white/15 bg-navy text-xs">
              Previous
            </Link>
          )}
          {pages.map((page, index) =>
            page === "…" ? (
              <span key={`gap-${index}`} className="grid h-11 w-5 place-items-center text-xs text-muted" aria-hidden="true">
                …
              </span>
            ) : (
              <Link key={page} href={link(page)} aria-current={page === query.page ? "page" : undefined} className={pageClass(page === query.page)}>
                {page}
              </Link>
            ),
          )}
          {query.page >= count ? (
            <span aria-disabled="true" className="grid h-11 w-16 place-items-center rounded-[var(--radius-btn)] border border-white/15 text-xs text-white/45">
              Next
            </span>
          ) : (
            <Link href={link(query.page + 1)} className="grid h-11 w-16 place-items-center rounded-[var(--radius-btn)] border border-white/15 bg-navy text-xs">
              Next
            </Link>
          )}
        </div>
        <Form action="/product-type/coming-soon" className="flex items-center gap-2">
          <HiddenFields query={query} omit={["page"]} />
          <label className="text-xs text-muted" htmlFor="coming-soon-page">
            Go to Page
          </label>
          <input
            id="coming-soon-page"
            name="page"
            type="number"
            min={1}
            max={count}
            defaultValue={Math.min(query.page, count)}
            className="h-11 w-16 rounded-[var(--radius-btn)] border border-white/15 bg-navy text-center text-xs"
          />
          <button type="submit" className="h-11 w-12 rounded-[var(--radius-btn)] border border-white/15 bg-navy text-xs">
            Go
          </button>
        </Form>
      </div>
      <p className="text-xs text-muted">
        Page {Math.min(query.page, count)} of {count} · {COMING_SOON_PAGE_SIZE} titles per page
      </p>
    </nav>
  );
}

function OutOfRange({ query }: { query: ComingSoonQuery }) {
  return (
    <div className="grid justify-items-center gap-4 rounded-lg border border-white/15 px-6 py-10 text-center" role="status">
      <h2 className="text-[22px] font-semibold">No titles on this page</h2>
      <p className="max-w-xl text-base text-white/70">This page is past the last result. The filters are unchanged.</p>
      <Link href={comingSoonPath(query, { page: 1 })} className="btn justify-center">
        First page
      </Link>
    </div>
  );
}

function EmptyState({ query }: { query: ComingSoonQuery }) {
  const href = clearFiltersHref(query);
  return (
    <div className="grid justify-items-center gap-4 rounded-lg border border-gold px-6 py-10 text-center" role="status">
      <svg width="56" height="56" viewBox="0 0 56 56" aria-hidden="true" className="text-gold">
        <circle cx="24" cy="24" r="12" fill="none" stroke="currentColor" strokeWidth="3" />
        <path d="M33 33 44 44" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
      </svg>
      <h2 className="text-[22px] font-semibold">No coming soon movies found</h2>
      <p className="max-w-xl text-base text-white/70">No movies match your search and filters. Try another title or fewer filters.</p>
      <div className="flex flex-wrap justify-center gap-3">
        <Link href={href} className="btn justify-center">
          Clear filters
        </Link>
        <Link href={href} className="btn-outline justify-center">
          Browse Coming Soon
        </Link>
      </div>
      <p className="text-xs text-muted">Clear filters to browse all coming soon movies.</p>
    </div>
  );
}

export function ComingSoonFailure({
  query,
  failure,
}: {
  query: ComingSoonQuery;
  failure: { code: CatalogFailureCode; message: string };
}) {
  const retry = comingSoonPath(query);
  return (
    <section className={comingPageClass}>
      <ComingSoonIntro />
      <div className="mt-8 rounded-lg border border-red-400/70 bg-red-950/40 px-6 py-5" role="alert">
        <h2 className="text-xl font-semibold">Coming soon movies could not be loaded</h2>
        <p className="mt-2 text-sm text-white/80">{failure.message}</p>
        <p className="mt-2 text-sm text-white/80">Your filters are still in the address bar.</p>
        <Link href={retry} className="btn mt-4 inline-flex">
          {failure.code === "unavailable" ? "Try again" : "Check again"}
        </Link>
        {failure.code === "incompatible" ? (
          <p className="mt-3 text-xs text-muted">Checking again reads the catalog. It does not repair or replace the index.</p>
        ) : null}
      </div>
    </section>
  );
}

export function ComingSoonLoading() {
  return (
    <section className={comingPageClass}>
      <ComingSoonIntro />
      <div className={comingColumnsClass}>
        <div className="min-w-0">
          <FilterColumn query={emptyComingSoonQuery} />
        </div>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-muted">
            <p>Coming soon titles</p>
            <p>Updating results...</p>
          </div>
          <ResultsToolbar query={emptyComingSoonQuery} />
          <div className="mt-4 rounded-lg border border-white/15 p-6" role="status">
            <h2 className="text-2xl font-semibold">Updating coming soon movies...</h2>
            <p className="mt-2 text-sm text-muted">Applying your selected filters and sorting.</p>
            <ul className="mt-4 grid grid-cols-2 gap-4 lg:grid-cols-[repeat(4,minmax(0,1fr))]">
              {Array.from({ length: COMING_SOON_PAGE_SIZE }, (_, index) => (
                <li key={index}>
                  <div className="aspect-[2/3] rounded bg-white/10" />
                  <p className="mt-2 text-xs text-muted">Loading...</p>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </section>
  );
}

export function ComingSoonCatalog({ query, items, total }: { query: ComingSoonQuery; items: Title[]; total: number }) {
  const countLabel = `${total} coming soon ${total === 1 ? "title" : "titles"}`;
  return (
    <section className={comingPageClass}>
      <ComingSoonIntro />
      <div className={comingColumnsClass}>
        <div className="min-w-0">
          <FilterColumn query={query} />
        </div>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-muted">
            <p aria-live="polite">{countLabel}</p>
            <p>{showingLabel(total, query.page)}</p>
          </div>
          <ResultsToolbar query={query} />
          {total === 0 ? (
            <div className="mt-6">
              <EmptyState query={query} />
            </div>
          ) : items.length === 0 ? (
            <div className="mt-6">
              <OutOfRange query={query} />
            </div>
          ) : query.view === "list" ? (
            <div className="mt-6 grid gap-6">
              {items.map((title) => (
                <TitleCard key={title.slug} title={title} layout="list" />
              ))}
            </div>
          ) : (
            <div className={comingCardGridClass}>
              {items.map((title) => (
                <TitleCard key={title.slug} title={title} layout="grid" />
              ))}
            </div>
          )}
          <div className="mt-8">
            <PaginationBar query={query} total={total} />
          </div>
        </div>
      </div>
    </section>
  );
}
