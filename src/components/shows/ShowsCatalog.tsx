"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Poster } from "@/components/TitleCard";
import { listedFormats, type Title } from "@/lib/catalog";
import { formatLine, pageCount, visiblePages } from "@/lib/coming-soon";
import type { CatalogFailureCode } from "@/lib/search";
import {
  SHOW_DECADES,
  SHOW_FORMAT_OPTIONS,
  SHOW_GENRES,
  SHOW_GENRE_PREVIEW,
  SHOW_RATINGS,
  SHOW_RATING_PREVIEW,
  SHOW_SORTS,
  SHOWS_PAGE_SIZE,
  clearShowsFilters,
  emptyShowsQuery,
  showSortLabel,
  showsPath,
  type ShowsQuery,
} from "@/lib/shows";

/** Page-local 1440 frame: 1328px content, the same measure as Coming Soon. */
const showsPageClass = "mx-auto w-[min(1328px,calc(100%-2rem))] py-10 sm:w-[min(1328px,calc(100%-3rem))] lg:py-12";
const showsColumnsClass = "mt-8 grid gap-8 lg:grid-cols-[minmax(0,224px)_minmax(0,1fr)]";
const showsCardGridClass =
  "mt-6 grid grid-cols-2 gap-4 lg:max-[1355px]:grid-cols-[repeat(4,minmax(0,1fr))] min-[1356px]:grid-cols-[repeat(4,minmax(0,246.5px))] min-[1356px]:gap-x-[22px] min-[1356px]:gap-y-[34px]";

function discCount(total: number) {
  return `${total} ${total === 1 ? "disc" : "discs"}`;
}

function bonusDisc(title: Title) {
  return /bonus/i.test(title.name);
}

export function ShowsIntro() {
  return (
    <header className="border-b border-white/15 pb-10 lg:grid lg:grid-cols-[288px_minmax(0,1fr)] lg:items-start lg:gap-11">
      <div>
        <span className="mb-2.5 block h-[3px] w-[42px] bg-gold" />
        <h1 className="text-3xl font-semibold tracking-tight sm:text-5xl lg:text-[58px] lg:leading-[63.8px] lg:tracking-[-2.8px]">Shows</h1>
      </div>
      <p className="mt-4 max-w-[840px] text-[17px] leading-[29.25px] text-white/80 lg:mt-0">
        Your next great series starts here. Explore CHOOVIE’s collection of television shows, from unforgettable classics to your latest obsession. Find your favorite seasons on DVD and Blu-ray, and settle in for another episode.
      </p>
    </header>
  );
}

function HiddenFields({ query, omit = [] }: { query: ShowsQuery; omit?: Array<keyof ShowsQuery> }) {
  const skip = new Set(omit);
  return (
    <>
      {!skip.has("s") && query.s ? <input type="hidden" name="s" value={query.s} /> : null}
      {!skip.has("formats") && query.formats.map((format) => <input key={format} type="hidden" name="format" value={format} />)}
      {!skip.has("genres") && query.genres.map((genre) => <input key={genre} type="hidden" name="genre" value={genre} />)}
      {!skip.has("ratings") && query.ratings.map((rating) => <input key={rating} type="hidden" name="rating" value={rating} />)}
      {!skip.has("decades") && query.decades.map((decade) => <input key={decade} type="hidden" name="decade" value={decade} />)}
      {!skip.has("year") && query.year ? <input type="hidden" name="year" value={query.year} /> : null}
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
  children?: ReactNode;
}) {
  const id = useId();
  return (
    <div className="border-b border-white/15 py-2">
      <button type="button" className="flex min-h-11 w-full items-center gap-3 text-left text-sm font-medium" aria-expanded={open} aria-controls={id} onClick={onToggle}>
        <span className="flex-1">{title}</span>
        <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" className="shrink-0 text-white/70">
          {open ? <path d="M3 10.5 8 5.5l5 5" fill="none" stroke="currentColor" strokeWidth="1.5" /> : <path d="M3 5.5 8 10.5l5-5" fill="none" stroke="currentColor" strokeWidth="1.5" />}
        </svg>
      </button>
      {children ? (
        <div id={id} className={open ? "pb-2" : "hidden"}>
          {children}
        </div>
      ) : (
        <div id={id} className="hidden" />
      )}
    </div>
  );
}

function CheckOption({ name, value, checked, label }: { name: string; value: string; checked: boolean; label?: string }) {
  return (
    <label className="flex min-h-9 items-center gap-2 text-xs text-white/70">
      <input type="checkbox" name={name} value={value} defaultChecked={checked} className="size-3.5 accent-[#c9953a]" />
      {label ?? value}
    </label>
  );
}

function FilterColumn({ idPrefix, query, total }: { idPrefix: string; query: ShowsQuery; total: number | null }) {
  const [formatOpen, setFormatOpen] = useState(true);
  const [soundOpen, setSoundOpen] = useState(false);
  const [genreOpen, setGenreOpen] = useState(true);
  const [ratingOpen, setRatingOpen] = useState(true);
  const [networkOpen, setNetworkOpen] = useState(false);
  const [decadeOpen, setDecadeOpen] = useState(query.decades.length > 0);
  const [statusOpen, setStatusOpen] = useState(false);
  const [genreQuery, setGenreQuery] = useState("");
  const [genresExpanded, setGenresExpanded] = useState(query.genres.some((genre) => SHOW_GENRES.findIndex((item) => item.label === genre) >= SHOW_GENRE_PREVIEW));
  const [ratingsExpanded, setRatingsExpanded] = useState(query.ratings.some((rating) => SHOW_RATINGS.indexOf(rating as (typeof SHOW_RATINGS)[number]) >= SHOW_RATING_PREVIEW));
  const formKey = JSON.stringify([query.s, query.formats, query.genres, query.ratings, query.decades, query.year, query.orderby]);
  const needle = genreQuery.trim().toLowerCase();
  const buttonLabel = total == null ? "Show discs" : `Show ${discCount(total)}`;

  return (
    <form key={formKey} action="/product-type/tv-shows" className="min-w-0 rounded-lg border border-line bg-panel p-4">
      <HiddenFields query={query} omit={["s", "formats", "genres", "ratings", "decades", "year", "page"]} />
      <h2 className="mb-1 flex items-center gap-2 border-b border-white/15 pb-3 text-sm font-medium">
        <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true" className="text-gold">
          <path d="M2 4.5h14M2 9h14M2 13.5h14" stroke="currentColor" strokeWidth="1.4" />
          <circle cx="6" cy="4.5" r="1.6" fill="currentColor" />
          <circle cx="12" cy="9" r="1.6" fill="currentColor" />
          <circle cx="7" cy="13.5" r="1.6" fill="currentColor" />
        </svg>
        Filters
      </h2>
      <Group title="Format" open={formatOpen} onToggle={() => setFormatOpen((open) => !open)}>
        {SHOW_FORMAT_OPTIONS.map((format) => (
          <CheckOption key={format.value} name="format" value={format.value} checked={query.formats.includes(format.value)} label={format.label} />
        ))}
      </Group>
      <Group title="Sound technology & dynamic range" open={soundOpen} onToggle={() => setSoundOpen((open) => !open)}>
        <p className="text-xs text-muted">Not listed on these sample discs.</p>
      </Group>
      <Group title="Show genres" open={genreOpen} onToggle={() => setGenreOpen((open) => !open)}>
        <input
          id={`${idPrefix}-genre-search`}
          type="search"
          value={genreQuery}
          onChange={(event) => setGenreQuery(event.target.value)}
          placeholder="Search genres"
          aria-label="Search genres"
          className="mb-1 h-9 w-full min-w-0 max-w-full rounded-[var(--radius-btn)] border border-white/15 bg-night px-2 text-xs text-white"
        />
        {SHOW_GENRES.map((genre, index) => {
          const matches = !needle || genre.label.toLowerCase().includes(needle);
          const selected = query.genres.includes(genre.label);
          const hidden = !selected && (!matches || (!genresExpanded && !needle && index >= SHOW_GENRE_PREVIEW));
          return (
            <span key={genre.label} className={hidden ? "hidden" : "block"}>
              <CheckOption name="genre" value={genre.label} checked={selected} label={genre.label} />
            </span>
          );
        })}
        {!genresExpanded && !needle ? (
          <button type="button" className="mt-1 text-sm font-medium text-gold" onClick={() => setGenresExpanded(true)}>
            See more
          </button>
        ) : null}
      </Group>
      <Group title="TV rating" open={ratingOpen} onToggle={() => setRatingOpen((open) => !open)}>
        {SHOW_RATINGS.map((rating, index) => {
          const hidden = !ratingsExpanded && index >= SHOW_RATING_PREVIEW && !query.ratings.includes(rating);
          return (
            <span key={rating} className={hidden ? "hidden" : "block"}>
              <CheckOption name="rating" value={rating} checked={query.ratings.includes(rating)} />
            </span>
          );
        })}
        {!ratingsExpanded ? (
          <button type="button" className="mt-1 text-sm font-medium text-gold" onClick={() => setRatingsExpanded(true)}>
            See more
          </button>
        ) : null}
      </Group>
      <Group title="Network & studio" open={networkOpen} onToggle={() => setNetworkOpen((open) => !open)}>
        <p className="text-xs text-muted">Not listed on these sample discs.</p>
      </Group>
      <Group title="Premiere decade" open={decadeOpen} onToggle={() => setDecadeOpen((open) => !open)}>
        {SHOW_DECADES.map((decade) => (
          <CheckOption key={decade} name="decade" value={decade} checked={query.decades.includes(decade)} label={`${decade}s`} />
        ))}
      </Group>
      <Group title="Series status" open={statusOpen} onToggle={() => setStatusOpen((open) => !open)}>
        <p className="text-xs text-muted">Not listed on these sample discs.</p>
      </Group>
      <button type="submit" className="btn mt-4 w-full justify-center">
        {buttonLabel}
      </button>
      <Link href={clearShowsFilters(query)} className="mt-3 block text-center text-sm text-muted hover:text-white">
        Reset all
      </Link>
    </form>
  );
}

function SortMenu({ query }: { query: ShowsQuery }) {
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
        className="flex h-11 w-full min-w-0 max-w-60 items-center justify-center rounded-[var(--radius-btn)] border border-line bg-navy px-4 text-sm font-medium sm:w-[136px]"
        aria-expanded={open}
        aria-haspopup="menu"
        aria-controls="shows-sort"
        onClick={() => setOpen((value) => !value)}
      >
        {showSortLabel(query.orderby)}
      </button>
      {open ? (
        <div
          ref={menuRef}
          id="shows-sort"
          role="menu"
          tabIndex={-1}
          aria-label="Sort shows"
          className="absolute right-0 z-20 mt-2 w-[min(280px,calc(100vw-2rem))] rounded-lg border-[1.5px] border-gold bg-navy p-3 shadow-[0_10px_14px_rgb(0_0_0/0.6)] outline-none"
        >
          <div className="flex items-center justify-between">
            <p className="font-semibold text-gold">Sort shows</p>
            <button type="button" aria-label="Close sort menu" className="grid size-11 place-items-center text-2xl leading-none" onClick={() => closeMenu(true)}>
              ×
            </button>
          </div>
          {SHOW_SORTS.map((sort) => {
            const selected = sort.id === query.orderby;
            return (
              <Link
                key={sort.id}
                role="menuitemradio"
                aria-checked={selected}
                href={showsPath(query, { orderby: sort.id, page: 1 })}
                className="mt-2 flex h-11 items-center rounded-[var(--radius-btn)] border border-white/15 px-4 text-sm"
                onClick={() => closeMenu(false)}
              >
                <span className="flex-1">{sort.label}</span>
                {selected ? <span className="text-gold">✓</span> : null}
              </Link>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}

function GenreMenu({ query }: { query: ShowsQuery }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const label = query.genres.length ? query.genres.join(", ") : "All Genres";
  useEffect(() => {
    if (!open) return;
    function onPointer(event: MouseEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onPointer);
    return () => document.removeEventListener("mousedown", onPointer);
  }, [open]);
  return (
    <div className="relative min-w-0" ref={rootRef}>
      <button type="button" className="flex h-11 max-w-full items-center gap-2 text-left text-base" aria-expanded={open} aria-haspopup="menu" onClick={() => setOpen((value) => !value)}>
        <span className="truncate">{label}</span>
        <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true" className="shrink-0">
          <path d="M2 4.5 6 8.5l4-4" fill="none" stroke="currentColor" strokeWidth="1.4" />
        </svg>
      </button>
      {open ? (
        <div role="menu" aria-label="Show genres" className="absolute left-0 z-20 mt-2 w-[min(240px,calc(100vw-2rem))] rounded-lg border border-line bg-navy p-2">
          <Link role="menuitem" href={showsPath(query, { genres: [], page: 1 })} className="block rounded px-3 py-2 text-sm hover:text-gold" onClick={() => setOpen(false)}>
            All Genres
          </Link>
          {SHOW_GENRES.map((genre) => (
            <Link
              key={genre.label}
              role="menuitem"
              href={showsPath(query, { genres: [genre.label], page: 1 })}
              className="block rounded px-3 py-2 text-sm hover:text-gold"
              onClick={() => setOpen(false)}
            >
              {genre.label}
            </Link>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function pageClass(current: boolean) {
  return `grid size-11 place-items-center rounded-[var(--radius-btn)] border text-xs ${current ? "border-gold bg-gold text-white" : "border-white/15 bg-navy text-white"}`;
}

function PaginationBar({ query, total }: { query: ShowsQuery; total: number }) {
  const count = pageCount(total, SHOWS_PAGE_SIZE);
  const pages = visiblePages(Math.min(query.page, count), count);
  const link = (page: number) => showsPath(query, { page });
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
              Next <span aria-hidden="true">→</span>
            </Link>
          )}
        </div>
        <form action="/product-type/tv-shows" className="flex items-center gap-2">
          <HiddenFields query={query} omit={["page"]} />
          <label className="text-xs text-muted" htmlFor="shows-page">
            Go to page
          </label>
          <input
            id="shows-page"
            name="page"
            type="number"
            min={1}
            max={count}
            defaultValue={Math.min(query.page, count)}
            className="h-11 w-16 rounded-[var(--radius-btn)] border border-white/15 bg-navy text-center text-xs"
          />
          <button type="submit" className="h-11 w-16 rounded-[var(--radius-btn)] border border-white/15 bg-navy text-xs">
            Submit
          </button>
        </form>
      </div>
      <p className="text-xs text-muted">
        Page {Math.min(query.page, count)} of {count}
      </p>
    </nav>
  );
}

function ShowDiscCard({ title }: { title: Title }) {
  const formats = formatLine(listedFormats(title));
  return (
    <article className="grid min-w-0 content-start">
      <Link href={`/product/${title.slug}`} className="relative block">
        <Poster title={title} className="rounded-[5px]! border border-white/[0.13]" />
        {bonusDisc(title) ? (
          <span className="absolute left-0 top-0 rounded bg-gold px-2 py-0.5 text-[10px] font-bold text-black" style={{ marginLeft: 8, marginTop: 8 }}>
            Bonus disc
          </span>
        ) : null}
      </Link>
      <div className="grid pt-[15px]">
        <h3 className="min-h-11 break-words pb-1.5 font-heading text-[15px] font-medium leading-[23.25px]">
          {title.name} ({title.year})
        </h3>
        <p className="min-h-8 pb-[13px] text-[10px] leading-4 text-gold">{title.genres.join(" / ")}</p>
        <p className="pb-3 text-[11px] leading-normal text-white/[0.76]">
          {title.runtime.trim() || "Runtime not listed"}
          {title.rating.trim() ? <span className="text-[10px] text-white"> {title.rating.trim()}</span> : null}
        </p>
        <p className="line-clamp-3 pb-4 text-[12px] leading-[21.6px] text-white/[0.66]">{title.synopsis}</p>
        <div className="flex h-11 items-center justify-between gap-3 border-t border-white/[0.13]">
          <p className="text-[10px] leading-[17px] text-white/[0.66]">{formats}</p>
          <Link href={`/product/${title.slug}`} className="inline-flex items-center gap-[5px] text-[10px] font-medium text-gold hover:text-gold-soft">
            More Info
            <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true" className="shrink-0">
              <path fill="currentColor" d="M4 1.5 8.5 6 4 10.5l-1-1L6.5 6 3 2.5l1-1z" />
            </svg>
          </Link>
        </div>
      </div>
    </article>
  );
}

function EmptyState({ query }: { query: ShowsQuery }) {
  const href = clearShowsFilters(query);
  return (
    <div className="grid justify-items-center gap-4 rounded-lg border border-white/15 px-6 py-10 text-center" role="status">
      <svg width="56" height="56" viewBox="0 0 56 56" aria-hidden="true" className="text-gold">
        <circle cx="24" cy="24" r="12" fill="none" stroke="currentColor" strokeWidth="3" />
        <path d="M33 33 44 44" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
      </svg>
      <h2 className="text-[22px] font-semibold">No shows found</h2>
      <p className="max-w-xl text-base text-white/70">No shows match your search and filters. Try another title, season or disc.</p>
      <div className="flex flex-wrap justify-center gap-3">
        <Link href={href} className="btn justify-center">
          Clear filters
        </Link>
        <Link href={href} className="btn-outline justify-center">
          Browse all shows
        </Link>
      </div>
      <p className="text-xs text-muted">Clear filters to browse all available show discs.</p>
    </div>
  );
}

function OutOfRange({ query }: { query: ShowsQuery }) {
  return (
    <div className="grid justify-items-center gap-4 rounded-lg border border-white/15 px-6 py-10 text-center" role="status">
      <h2 className="text-[22px] font-semibold">No discs on this page</h2>
      <p className="max-w-xl text-base text-white/70">This page is past the last result. The filters are unchanged.</p>
      <Link href={showsPath(query, { page: 1 })} className="btn justify-center">
        First page
      </Link>
    </div>
  );
}

function ResultSkeleton() {
  return (
    <li>
      <div className="aspect-[2/3] rounded bg-white/10" />
      <p className="mt-2 text-xs text-muted">Loading disc…</p>
    </li>
  );
}

export function ShowsLoading() {
  return (
    <section className={showsPageClass}>
      <ShowsIntro />
      <div className={showsColumnsClass}>
        <div className="min-w-0 max-lg:hidden">
          <FilterColumn idPrefix="loading" query={emptyShowsQuery} total={null} />
        </div>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-muted">
            <p>Shows</p>
            <p>Updating results…</p>
          </div>
          <div className="mt-4 flex items-center justify-between gap-3">
            <p className="max-lg:hidden">All Genres</p>
            <span className="btn-outline h-11 px-4 lg:hidden">Filters</span>
            <span className="flex h-11 w-[136px] items-center justify-center rounded-[var(--radius-btn)] border border-line bg-navy px-4 text-sm font-medium">Newest</span>
          </div>
          <div className="mt-4 rounded-lg border border-white/15 p-6" role="status">
            <h2 className="text-2xl font-semibold">Updating shows…</h2>
            <p className="mt-2 text-sm text-muted">Applying your selected filters and sorting.</p>
            <ul className="mt-4 grid grid-cols-2 gap-4 lg:grid-cols-4">
              {Array.from({ length: SHOWS_PAGE_SIZE }, (_, index) => (
                <ResultSkeleton key={index} />
              ))}
            </ul>
          </div>
        </div>
      </div>
    </section>
  );
}

export function ShowsFailure({
  query,
  failure,
}: {
  query: ShowsQuery;
  failure: { code: CatalogFailureCode; message: string };
}) {
  return (
    <section className={showsPageClass}>
      <ShowsIntro />
      <div className="mt-8 rounded-lg border border-red-400/70 bg-red-950/40 px-6 py-5" role="alert">
        <h2 className="text-xl font-semibold">Shows could not be loaded</h2>
        <p className="mt-2 text-sm text-white/80">{failure.message}</p>
        <p className="mt-2 text-sm text-white/80">Your filters are still in the address bar. Sample discs were not substituted.</p>
        <Link href={showsPath(query)} className="btn mt-4 inline-flex">
          {failure.code === "unavailable" ? "Try again" : "Check again"}
        </Link>
      </div>
    </section>
  );
}

export function ShowsCatalog({ query, items, total }: { query: ShowsQuery; items: Title[]; total: number }) {
  const [filtersOpen, setFiltersOpen] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const pages = pageCount(total, SHOWS_PAGE_SIZE);
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!filtersOpen || !dialog) return;
    if (typeof dialog.showModal === "function" && !dialog.open) dialog.showModal();
    function onClose() {
      setFiltersOpen(false);
    }
    dialog.addEventListener("close", onClose);
    return () => dialog.removeEventListener("close", onClose);
  }, [filtersOpen]);

  return (
    <section className={showsPageClass}>
      <ShowsIntro />
      <div className={showsColumnsClass}>
        <div className="min-w-0 max-lg:hidden">
          <FilterColumn idPrefix="desk" query={query} total={total} />
        </div>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-muted">
            <p aria-live="polite">{discCount(total)}</p>
            <p>
              {discCount(total)}
              {total > 0 ? ` · ${pages} ${pages === 1 ? "page" : "pages"}` : ""}
            </p>
          </div>
          <div className="mt-4 flex items-center justify-between gap-3">
            <div className="min-w-0 max-lg:hidden">
              <GenreMenu query={query} />
            </div>
            <button type="button" className="btn-outline h-11 px-4 lg:hidden" onClick={() => setFiltersOpen(true)}>
              Filters
            </button>
            <SortMenu query={query} />
          </div>
          {total === 0 ? (
            <div className="mt-6">
              <EmptyState query={query} />
            </div>
          ) : items.length === 0 ? (
            <div className="mt-6">
              <OutOfRange query={query} />
            </div>
          ) : (
            <div className={showsCardGridClass}>
              {items.map((title) => (
                <ShowDiscCard key={title.slug} title={title} />
              ))}
            </div>
          )}
          {total > 0 ? (
            <div className="mt-8">
              <PaginationBar query={query} total={total} />
            </div>
          ) : null}
        </div>
      </div>
      {filtersOpen ? (
        <dialog
          ref={dialogRef}
          aria-label="Filters"
          className="m-auto max-h-[min(860px,calc(100%-2rem))] w-[min(720px,calc(100%-2rem))] overflow-hidden rounded-md border border-line bg-navy p-4 text-white backdrop:bg-black/70"
          onClose={() => setFiltersOpen(false)}
        >
          <button type="button" className="btn-outline mb-3 h-11 px-4" onClick={() => dialogRef.current?.close()}>
            Done
          </button>
          <div className="max-h-[70vh] overflow-y-auto">
            <FilterColumn idPrefix="drawer" query={query} total={total} />
          </div>
        </dialog>
      ) : null}
    </section>
  );
}
