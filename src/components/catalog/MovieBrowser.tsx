"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { TitleCard } from "@/components/TitleCard";
import type { Title } from "@/lib/catalog";
import {
  MOVIE_FORMATS,
  SORTS,
  hasLocalRefinement,
  movieHref,
  optionsFrom,
  refineMovies,
  type MovieQuery,
} from "./browse";
import styles from "./catalog.module.css";

const INTRO =
  "Experience the thrill of movie nights with Choovie Rentals! Dive into our vast collection, where you can effortlessly rent the latest releases or timeless classics. Elevate your entertainment at the click of a button. Movie magic awaits – rent with Choovie and let the cinematic adventure begin!";


function FilterFields({
  query,
  genres,
  ratings,
  idPrefix,
}: {
  query: MovieQuery;
  genres: string[];
  ratings: string[];
  idPrefix: string;
}) {
  return (
    <>
      <p className={styles.filtersTitle}>Filters</p>
      <Link className={`${styles.textAction} choovie-link`} href={movieHref(query, { format: "", genres: [], ratings: [], from: "", to: "" })}>
        Clear all
      </Link>
      <div className={styles.group}>
        <p className={styles.groupSummary}>Format</p>
        <div className={styles.options}>
          {MOVIE_FORMATS.map((format) => (
            <Link
              key={format}
              className={styles.option}
              href={movieHref(query, { format: query.format === format ? "" : format })}
              aria-current={query.format === format ? "true" : undefined}
            >
              <span className={styles.check} aria-hidden="true">
                {query.format === format ? "✓" : ""}
              </span>
              {format}
            </Link>
          ))}
        </div>
      </div>
      <fieldset className={styles.group}>
        <legend className={styles.groupSummary}>Video Genre</legend>
        {genres.length > 0 ? (
          <div className={styles.options}>
            {genres.map((genre) => (
              <label key={genre} className={styles.option}>
                <input type="checkbox" name="genre" value={genre} defaultChecked={query.genres.includes(genre)} />
                {genre}
              </label>
            ))}
          </div>
        ) : (
          <p className={styles.note}>No genres in the loaded results.</p>
        )}
      </fieldset>
      <fieldset className={styles.group}>
        <legend className={styles.groupSummary}>MPAA Rating</legend>
        {ratings.length > 0 ? (
          <div className={styles.options}>
            {ratings.map((rating) => (
              <label key={rating} className={styles.option}>
                <input type="checkbox" name="rating" value={rating} defaultChecked={query.ratings.includes(rating)} />
                {rating}
              </label>
            ))}
          </div>
        ) : (
          <p className={styles.note}>No ratings in the loaded results.</p>
        )}
      </fieldset>
      <fieldset className={styles.group}>
        <legend className={styles.groupSummary}>Release Year</legend>
        <div className={styles.yearFields}>
          <label>
            From
            <input id={`${idPrefix}-from`} name="from" inputMode="numeric" maxLength={4} defaultValue={query.from} />
          </label>
          <label>
            To
            <input id={`${idPrefix}-to`} name="to" inputMode="numeric" maxLength={4} defaultValue={query.to} />
          </label>
        </div>
      </fieldset>
      <p className={styles.note}>
        Format searches the catalog. Genre, rating, and year refine only the titles already loaded on this page.
      </p>
    </>
  );
}
function SortSelect({ query, id }: { query: MovieQuery; id: string }) {
  const router = useRouter();
  return (
    <div className={styles.sort}>
      <label className={styles.sortLabel} htmlFor={id}>
        Sort
      </label>
      <select
        id={id}
        className={styles.sortSelect}
        value={query.sort}
        onChange={(event) => {
          const sort = event.target.value;
          if (sort !== "newest" && sort !== "oldest" && sort !== "title") return;
          router.push(movieHref(query, { sort }));
        }}
      >
        {SORTS.map((sort) => (
          <option key={sort.id} value={sort.id}>
            {sort.label}
          </option>
        ))}
      </select>
    </div>
  );
}


export function MovieBrowser({ items, total, query }: { items: Title[]; total: number; query: MovieQuery }) {
  const [filtersOpen, setFiltersOpen] = useState(false);
  const sortId = useId();
  const filtersButton = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLFormElement>(null);
  const genres = optionsFrom(items, (title) => title.genres);
  const ratings = optionsFrom(items, (title) => (title.rating ? [title.rating] : []));
  const visible = refineMovies(items, query);
  const local = hasLocalRefinement(query);
  const partial = total > items.length;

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
          {query.sort !== "newest" ? <input type="hidden" name="sort" value={query.sort} /> : null}
          {query.view === "list" ? <input type="hidden" name="view" value="list" /> : null}
          <FilterFields query={query} genres={genres} ratings={ratings} idPrefix="desktop" />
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
                {query.sort !== "newest" ? <input type="hidden" name="sort" value={query.sort} /> : null}
                {query.view === "list" ? <input type="hidden" name="view" value="list" /> : null}
                <FilterFields query={query} genres={genres} ratings={ratings} idPrefix="mobile" />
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
            <p className={styles.meta}>
              {visible.length} of {items.length} loaded {items.length === 1 ? "movie" : "movies"}
              {query.s ? ` for “${query.s}”` : ""}
              {query.format ? ` · ${query.format}` : ""}
            </p>
            <p className={styles.meta}>
              {total} {total === 1 ? "title" : "titles"} in catalog
              {partial ? " · showing the loaded portion" : ""}
              {local && partial ? " · filters apply to loaded titles only" : ""}
            </p>
          </div>
          <div className={styles.toolbar}>
            <p className={styles.toolbarLabel}>{query.genres.length === 1 ? query.genres[0] : "All Genres"}</p>
            <SortSelect query={query} id={`${sortId}-desktop`} />
            <div className={styles.viewToggle} role="group" aria-label="Result layout">
              <Link href={movieHref(query, { view: "grid" })} aria-current={query.view === "grid" ? "true" : undefined}>
                Grid
              </Link>
              <Link href={movieHref(query, { view: "list" })} aria-current={query.view === "list" ? "true" : undefined}>
                List
              </Link>
            </div>
          </div>
          {visible.length > 0 ? (
            <div className={query.view === "list" ? styles.list : styles.grid}>
              {visible.map((title) => (
                <TitleCard key={title.slug} title={title} />
              ))}
            </div>
          ) : (
            <div className={styles.empty}>
              <h2>No titles match</h2>
              <p className={styles.emptyCopy}>Try another search, format, or clear the loaded-title refinements.</p>
              <Link className={`${styles.back} choovie-press`} href="/product-type/movies">
                Clear movie filters
              </Link>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
