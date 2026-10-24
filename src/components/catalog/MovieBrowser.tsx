"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { TitleCard } from "@/components/TitleCard";
import type { Title } from "@/lib/catalog";
import {
  MOVIE_FORMATS,
  PAGE_SIZE,
  SORTS,
  hasLocalRefinement,
  movieHref,
  optionsFrom,
  pageMovies,
  refineMovies,
  type MovieQuery,
} from "./browse";
import styles from "./catalog.module.css";

const INTRO =
  "Experience the thrill of movie nights with Choovie Rentals! Dive into our vast collection, where you can effortlessly rent the latest releases or timeless classics. Elevate your entertainment at the click of a button. Movie magic awaits – rent with Choovie and let the cinematic adventure begin!";


function FilterGroup({ title, children, initialOpen = true }: { title: string; children: ReactNode; initialOpen?: boolean }) {
  const [open, setOpen] = useState(initialOpen);
  return (
    <fieldset className={styles.group}>
      <button type="button" className={styles.groupSummary} aria-expanded={open} onClick={() => setOpen((value) => !value)}>
        {title}
        <span className={styles.mark} aria-hidden="true">{open ? "−" : "+"}</span>
      </button>
      {open && children}
    </fieldset>
  );
}

const SOUND_OPTIONS = ["DTS-HD Master Audio 5.1", "Dolby Atmos/DTS: X", "SDR", "HDR10", "HDR10+", "Dolby Vision", "Dolby TrueHD", "DTS:X"];
const GENRE_OPTIONS = ["Action", "Adventure", "Animation", "Children", "Comedy", "Crime", "Drama", "Fantasy", "Musical", "Science Fiction", "Thriller", "Western"];
const RATING_OPTIONS = ["G", "PG", "PG-13", "R", "NC-17", "NR"];
const BOUTIQUE_OPTIONS = ["Criterion", "Arrow", "Shout Factory", "Kino Lorber", "Vinegar Syndrome"];

function ChoiceList({ name, options, selected }: { name: string; options: string[]; selected: string[] }) {
  const [limit, setLimit] = useState(6);
  return (
    <div className={styles.options}>
      {options.slice(0, limit).map((option) => (
        <label key={option} className={styles.option}>
          <input type="checkbox" name={name} value={option} defaultChecked={selected.includes(option)} />
          {option}
        </label>
      ))}
      {options.length > limit && <button type="button" className={styles.textAction} onClick={() => setLimit(options.length)}>See more</button>}
    </div>
  );
}

function FilterFields({ query, idPrefix }: { query: MovieQuery; genres: string[]; ratings: string[]; sounds: string[]; boutiques: string[]; idPrefix: string }) {
  return (
    <>
      <p className={styles.filtersTitle}>Filters</p>
      <Link className={`${styles.textAction} choovie-link`} href={movieHref(query, { format: "", genres: [], genreSearch: "", ratings: [], sounds: [], boutiques: [], from: "", to: "" })}>Clear all</Link>
      <div className={styles.group}>
        <p className={styles.groupSummary}>Format</p>
        <div className={styles.options}>
          {["4K UHD", "DVD", "Blu-Ray", "Blu-Ray + Blu-Ray 3D"].map((format) => (
            <Link key={format} className={styles.option} href={movieHref(query, { format: query.format === format ? "" : format })} aria-current={query.format === format ? "true" : undefined}>
              <span className={styles.check} aria-hidden="true">{query.format === format ? "✓" : ""}</span>{format}
            </Link>
          ))}
        </div>
      </div>
      <FilterGroup title="Sound Technology & Dynamic Range"><ChoiceList name="sound" options={SOUND_OPTIONS} selected={query.sounds} /></FilterGroup>
      <FilterGroup title="Video Genre">
        <label className={styles.genreSearch}>Search genres<input name="genreSearch" defaultValue={query.genreSearch} aria-label="Search genres" placeholder="Search genres" /></label>
        <button type="button" className={styles.textAction}>Clear search</button>
        <ChoiceList name="genre" options={GENRE_OPTIONS} selected={query.genres} />
      </FilterGroup>
      <FilterGroup title="MPAA Rating" initialOpen={false}><ChoiceList name="rating" options={RATING_OPTIONS} selected={query.ratings} /></FilterGroup>
      <FilterGroup title="Boutique Label" initialOpen={false}><ChoiceList name="boutique" options={BOUTIQUE_OPTIONS} selected={query.boutiques} /></FilterGroup>
      <div className={styles.group}>
        <p className={styles.groupSummary}>Release Year</p>
        <button type="button" className={styles.textAction}>{query.from || "1908"}–{query.to || "2026"}</button>
        <div className={styles.yearFields}>
          <label className={styles.visuallyHidden}>From<input id={`${idPrefix}-from`} name="from" inputMode="numeric" maxLength={4} defaultValue={query.from} /></label>
          <label className={styles.visuallyHidden}>To<input id={`${idPrefix}-to`} name="to" inputMode="numeric" maxLength={4} defaultValue={query.to} /></label>
        </div>
      </div>
      <p className={styles.note}>18-title sample. Sound and label metadata are unverified; selecting these options excludes unknown titles.</p>
    </>
  );
}

function SortSelect({ query, id }: { query: MovieQuery; id: string }) {
  const router = useRouter();
  return (
    <div className={styles.sort}>
      <label className={styles.sortLabel} htmlFor={id}>Sort</label>
      <select id={id} className={styles.sortSelect} value={query.orderby} onChange={(event) => {
        const orderby = event.target.value;
        if (orderby !== "name" && orderby !== "newest" && orderby !== "release-year") return;
        router.push(movieHref(query, { orderby }));
      }}>
        {SORTS.map((sort) => <option key={sort.id} value={sort.id}>{sort.label}</option>)}
      </select>
    </div>
  );
}

function Pagination({ query, pages }: { query: MovieQuery; pages: number }) {
  const router = useRouter();
  return (
    <nav className={styles.pagination} aria-label="Movie pages">
      {Array.from({ length: pages }, (_, index) => index + 1).map((page) => (
        <Link key={page} href={movieHref(query, { page }, false)} aria-current={page === query.page ? "page" : undefined}>{page}</Link>
      ))}
      <form onSubmit={(event) => {
        event.preventDefault();
        const value = Number(new FormData(event.currentTarget).get("page"));
        if (Number.isInteger(value) && value >= 1 && value <= pages) router.push(movieHref(query, { page: value }, false));
      }}>
        <label>Go to page<input name="page" inputMode="numeric" min={1} max={pages} aria-label="Go to page" /></label>
        <button type="submit">Go</button>
      </form>
    </nav>
  );
}


export function MovieBrowser({ items, total, query }: { items: Title[]; total: number; query: MovieQuery }) {
  const [filtersOpen, setFiltersOpen] = useState(false);
  const sortId = useId();
  const filtersButton = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLFormElement>(null);
  const genres = optionsFrom(items, (title) => title.genres);
  const ratings = optionsFrom(items, (title) => (title.rating ? [title.rating] : []));
  const sounds = optionsFrom(items, (title) => (title.sound ? [title.sound] : []));
  const boutiques = optionsFrom(items, (title) => (title.boutique ? [title.boutique] : []));
  const refined = refineMovies(items, query);
  const paged = pageMovies(refined, query.page, PAGE_SIZE);
  const filters = { query, genres, ratings, sounds, boutiques };

  useEffect(() => {
    setFiltersOpen(false);
  }, [query]);

  useEffect(() => {
    if (!filtersOpen) return;
    const panel = panelRef.current;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const controls = () =>
      panel
        ? [...panel.querySelectorAll<HTMLElement>("a[href], button:not([disabled]), input:not([type='hidden']):not([disabled]), select:not([disabled]), textarea:not([disabled])")].filter((node) => {
            let current: HTMLElement | null = node;
            while (current) {
              const style = getComputedStyle(current);
              if (style.display === "none" || style.visibility === "hidden") return false;
              current = current.parentElement;
            }
            return true;
          })
        : [];
    const initial = controls();
    (initial.find((node) => node.textContent?.trim() === "Close") ?? initial[0])?.focus();

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        setFiltersOpen(false);
        return;
      }
      if (event.key !== "Tab") return;
      const items = controls();
      if (items.length === 0) {
        event.preventDefault();
        return;
      }
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      if (event.shiftKey && (active === first || !panel?.contains(active))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (active === last || !panel?.contains(active))) {
        event.preventDefault();
        first.focus();
      }
    }

    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", onKeyDown);
      filtersButton.current?.focus();
    };
  }, [filtersOpen]);

  return (
    <section className={`shell ${styles.page}`}>
      <header className={styles.intro}>
        <div>
          <div className={styles.kicker} aria-hidden="true" />
          <h1 className={styles.heading}>Movies</h1>
        </div>
        <p className={styles.lede}>{INTRO}</p>
      </header>
      <div className={styles.layout}>
        <form className={styles.sidebar} data-catalog-sidebar aria-label="Movie filters" action="/product-type/movies">
          {query.s ? <input type="hidden" name="s" value={query.s} /> : null}
          {query.format ? <input type="hidden" name="format" value={query.format} /> : null}
          {query.orderby !== "newest" ? <input type="hidden" name="orderby" value={query.orderby} /> : null}
          {query.view === "list" ? <input type="hidden" name="view" value="list" /> : null}
          <FilterFields {...filters} idPrefix="desktop" />
          <div className={styles.actions}>
            <button type="submit" className={`${styles.apply} choovie-press`}>
              Apply filters
            </button>
          </div>
        </form>
        <div className={styles.results}>
          <h2 className={styles.visuallyHidden}>Movie results</h2>
          <div className={styles.mobileBar}>
            <button
              ref={filtersButton}
              type="button"
              className={`${styles.toolButton} choovie-press`}
              aria-expanded={filtersOpen}
              aria-controls="movie-filters"
              onClick={() => setFiltersOpen(true)}
            >
              Filters
            </button>
            <SortSelect query={query} id={`${sortId}-mobile`} />
          </div>
          {filtersOpen && (
            <div className={styles.drawer} data-catalog-drawer onClick={() => setFiltersOpen(false)}>
              <form
                ref={panelRef}
                id="movie-filters"
                className={styles.drawerPanel}
                role="dialog"
                aria-modal="true"
                aria-label="Movie filters"
                action="/product-type/movies"
                onClick={(event) => event.stopPropagation()}
              >
                {query.s ? <input type="hidden" name="s" value={query.s} /> : null}
                {query.format ? <input type="hidden" name="format" value={query.format} /> : null}
                {query.orderby !== "newest" ? <input type="hidden" name="orderby" value={query.orderby} /> : null}
                {query.view === "list" ? <input type="hidden" name="view" value="list" /> : null}
                <FilterFields {...filters} idPrefix="mobile" />
                <div className={styles.actions}>
                  <button type="submit" className={`${styles.apply} choovie-press`}>
                    Apply filters
                  </button>
                  <button type="button" className={styles.textAction} onClick={() => setFiltersOpen(false)}>
                    Close
                  </button>
                </div>
              </form>
            </div>
          )}
          <div className={styles.metaRow}>
            <p className={styles.meta}>{paged.items.length} of {refined.length} matching {refined.length === 1 ? "movie" : "movies"}{query.s ? ` for “${query.s}”` : ""}</p>
            <p className={styles.meta}>{total} {total === 1 ? "title" : "titles"} in catalog</p>
          </div>
          <div className={styles.toolbar}>
            <p className={styles.toolbarLabel}>{query.genres.length === 1 ? query.genres[0] : "All Genres"}</p>
            <SortSelect query={query} id={`${sortId}-desktop`} />
            <div className={styles.viewToggle} role="group" aria-label="Result layout">
              <Link href={movieHref(query, { view: "grid" })} aria-current={query.view === "grid" ? "true" : undefined}>Grid</Link>
              <Link href={movieHref(query, { view: "list" })} aria-current={query.view === "list" ? "true" : undefined}>List</Link>
            </div>
          </div>
          {paged.items.length > 0 ? (
            <div className={query.view === "list" ? styles.list : styles.grid}>{paged.items.map((title) => <TitleCard key={title.slug} title={title} />)}</div>
          ) : (
            <div className={styles.empty}><h2>No titles match</h2><p className={styles.emptyCopy}>Try another search or clear the filters.</p><Link className={`${styles.back} choovie-press`} href="/product-type/movies">Clear movie filters</Link></div>
          )}
          {paged.pages > 1 && <Pagination query={{ ...query, page: paged.page }} pages={paged.pages} />}
        </div>
      </div>
    </section>
  );
}
