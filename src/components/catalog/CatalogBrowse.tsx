import Link from "next/link";
import styles from "./catalog.module.css";

type BrowsePageProps = {
  title: string;
  lede: string;
  countLabel: string;
  emptyTitle: string;
  emptyCopy: string;
  filters: string[];
};

function Shell({ title, lede, countLabel, emptyTitle, emptyCopy, filters }: BrowsePageProps) {
  return (
    <section className={`shell ${styles.page}`}>
      <header className={styles.intro}>
        <div>
          <div className={styles.kicker} aria-hidden="true" />
          <h1 className={styles.heading}>{title}</h1>
        </div>
        <p className={styles.lede}>{lede}</p>
      </header>
      <div className={styles.layout}>
        <aside className={styles.sidebar} aria-label={`${title} filters`}>
          <p className={styles.filtersTitle}>Filters</p>
          <button type="button" className={styles.textAction} disabled>
            Clear all
          </button>
          {filters.map((filter) => (
            <details key={filter} className={styles.group}>
              <summary className={styles.groupSummary}>
                {filter} <span className={styles.mark}>+</span>
              </summary>
              <p className={styles.note}>No loaded titles to filter.</p>
            </details>
          ))}
          <button type="button" className={styles.apply} disabled>
            Apply filters
          </button>
          <p className={styles.note}>Controls stay visible for the catalog layout. They do nothing until a real catalog is available.</p>
        </aside>
        <div className={styles.results}>
          <div className={styles.mobileBar}>
            <button type="button" className={styles.toolButton} disabled>
              Filters
            </button>
            <button type="button" className={styles.toolButton} disabled aria-pressed="true">
              Newest
            </button>
          </div>
          <div className={styles.metaRow}>
            <p className={styles.meta}>{countLabel}</p>
            <p className={styles.meta}>No pages to browse</p>
          </div>
          <div className={styles.toolbar}>
            <p className={styles.toolbarLabel}>All Genres</p>
            <div className={styles.sort} role="group" aria-label={`Sort ${title}`}>
              <button type="button" aria-pressed="true" disabled>
                Newest
              </button>
              <button type="button" aria-pressed="false" disabled>
                Oldest
              </button>
            </div>
            <div className={styles.viewToggle} role="group" aria-label="Result layout">
              <button type="button" aria-pressed="true" disabled>
                Grid
              </button>
              <button type="button" aria-pressed="false" disabled>
                List
              </button>
            </div>
          </div>
          <div className={styles.empty}>
            <h2>{emptyTitle}</h2>
            <p className={styles.emptyCopy}>{emptyCopy}</p>
            <Link className={`${styles.back} choovie-press`} href="/product-type/movies">
              Browse movies
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}

export function ShowsBrowse() {
  return (
    <Shell
      title="Shows"
      lede="Your next great series starts here. Explore CHOOVIE’s collection of television shows, from unforgettable classics to your latest obsession. Find your favorite seasons on DVD and Blu-ray, and settle in for another episode."
      countLabel="0 discs loaded"
      emptyTitle="TV shows are not available yet"
      emptyCopy="There is no show catalog to search. Filters, sort, and page controls stay in place, but they cannot list discs that have not been loaded."
      filters={["Format", "Show genres", "TV rating", "Premiere decade"]}
    />
  );
}

export function ComingSoonBrowse() {
  return (
    <Shell
      title="Coming Soon"
      lede="Discover what’s coming next to Choovie Rentals. Explore upcoming additions, revisit familiar favourites, and find your next movie night in 4K UHD or Blu-Ray."
      countLabel="0 coming soon titles"
      emptyTitle="No upcoming titles are listed"
      emptyCopy="Release inventory is not connected. This page does not invent upcoming movies, dates, or rental formats."
      filters={["Format", "Video Genre", "MPAA Rating", "Release Year"]}
    />
  );
}
