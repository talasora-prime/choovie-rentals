import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Poster } from "@/components/TitleCard";
import styles from "@/components/catalog/catalog.module.css";
import { findTitle, titles, type Title } from "@/lib/catalog";

export function generateStaticParams() {
  return titles.map((title) => ({ slug: title.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  return { title: findTitle(slug)?.name ?? "Title" };
}

function relatedTitles(title: Title) {
  const sameGenre = titles.filter(
    (candidate) => candidate.slug !== title.slug && candidate.genres.some((genre) => title.genres.includes(genre)),
  );
  const rest = titles.filter(
    (candidate) => candidate.slug !== title.slug && !sameGenre.some((match) => match.slug === candidate.slug),
  );
  return [...sameGenre, ...rest].slice(0, 6);
}

export default async function TitleDetail({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const title = findTitle(slug);
  if (!title) notFound();
  const related = relatedTitles(title);
  const backHref = title.kind === "show" ? "/product-type/tv-shows" : "/product-type/movies";
  const backLabel = title.kind === "show" ? "Back to Shows" : "Back to Movies";

  return (
    <article className={`shell ${styles.detail}`}>
      <Link className={`${styles.back} choovie-press`} href={backHref}>
        ← {backLabel}
      </Link>
      <div className={styles.hero}>
        <Poster title={title} className="text-lg" />
        <div>
          {title.genres.length > 0 && <p className={styles.badge}>{title.genres.join(" / ")}</p>}
          <h1 className={styles.detailTitle}>
            {title.name}
            {title.year > 0 ? ` (${title.year})` : ""}
          </h1>
          {title.synopsis && <p className={styles.synopsis}>{title.synopsis}</p>}
          <dl className={styles.factsGrid}>
            <div><dt>Release year</dt><dd>{title.year > 0 ? title.year : "Unknown"}</dd></div>
            <div><dt>Runtime / rating</dt><dd>{title.runtime || "Unknown"}{title.rating ? ` · ${title.rating}` : ""}</dd></div>
            <div><dt>Available formats</dt><dd className={styles.gold}>{title.formats.join(", ") || "None listed"}</dd></div>
            <div><dt>Sound Technology & Dynamic Range</dt><dd>TBA</dd></div>
            {title.director && <div><dt>Director</dt><dd>{title.director}</dd></div>}
            {title.cast && title.cast.length > 0 && <div><dt>Cast</dt><dd>{title.cast.join(", ")}</dd></div>}
          </dl>
          <section className={styles.rental} aria-labelledby="rental-options">
            <h2 id="rental-options">Rental options</h2>
            <p>Choose a format</p>
            <fieldset className={styles.formats}>
              <legend className={styles.visuallyHidden}>Select format</legend>
              {title.formats.slice(0, 2).map((format, index) => (
                <label key={format} className={styles.format}>
                  <input className={styles.visuallyHidden} type="radio" name="format" value={format} defaultChecked={index === 0} />
                  {format}
                </label>
              ))}
            </fieldset>
            <div className={styles.purchase}>
              <Link className="btn" href="/my-account">Add to cart</Link>
              <Link className="btn-outline" href="/movie-que">Add to Movie Queue</Link>
              <button type="button" className="btn-outline" disabled>Play Trailer</button>
            </div>
            <p className={styles.note}>Log in to rent this movie or save it to your Movie Queue.</p>
          </section>
        </div>
      </div>
      {related.length > 0 && (
        <section className={styles.related} aria-labelledby="related-heading">
          <div>
            <h2 id="related-heading">Related {title.kind === "show" ? "Shows" : "Movies"}</h2>
            <p className={styles.note}>Explore more movies from the catalog.</p>
          </div>
          <div className={styles.relatedGrid}>
            {related.map((item) => (
              <Link key={item.slug} className={`${styles.relatedCard} choovie-press`} href={`/product/${item.slug}`}>
                <Poster title={item} />
                <span>
                  {item.name}
                  {item.year > 0 ? ` (${item.year})` : ""}
                </span>
              </Link>
            ))}
          </div>
        </section>
      )}
    </article>
  );
}
