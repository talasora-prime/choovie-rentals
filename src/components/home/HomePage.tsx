import Link from "next/link";
import { TitleCard } from "@/components/TitleCard";
import type { Title } from "@/lib/catalog";
import { FEATURED_SHOWS, HERO_IMAGE } from "@/components/marketing/figma-assets";
import { HomeFaq } from "./HomeFaq";
import styles from "./home.module.css";

function showHref(title: string) {
  return `/product-type/tv-shows?s=${encodeURIComponent(title)}`;
}

function Arrow() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
      <path d="M3 8h10M9 4l4 4-4 4" fill="none" stroke="currentColor" strokeWidth="1.6" />
    </svg>
  );
}

const BENEFITS = [
  {
    label: "4K Ultra HD, Blu-ray & DVD",
    icon: (
      <svg width="22" height="22" viewBox="0 0 22 22" aria-hidden="true">
        <circle cx="11" cy="11" r="8" fill="none" stroke="currentColor" strokeWidth="1.5" />
        <circle cx="11" cy="11" r="2.2" fill="none" stroke="currentColor" strokeWidth="1.5" />
      </svg>
    ),
  },
  {
    label: "No late fees",
    icon: (
      <svg width="22" height="22" viewBox="0 0 22 22" aria-hidden="true">
        <circle cx="11" cy="11" r="8" fill="none" stroke="currentColor" strokeWidth="1.5" />
        <path d="M8 8.5h6M8 11h6M8 13.5h4" fill="none" stroke="currentColor" strokeWidth="1.5" />
      </svg>
    ),
  },
  {
    label: "Shipped fast to your door",
    icon: (
      <svg width="22" height="22" viewBox="0 0 22 22" aria-hidden="true">
        <path d="M3 14.5 11 5l8 9.5H3Z" fill="none" stroke="currentColor" strokeWidth="1.5" />
        <path d="M6 14.5V17h10v-2.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
      </svg>
    ),
  },
];

export function HomePage({ movies, catalogUnavailable = false }: { movies: Title[]; catalogUnavailable?: boolean }) {
  return (
    <>
      <section className={styles.hero} aria-labelledby="home-hero-title">
        <div className={styles.heroPhoto}>
          <img src={HERO_IMAGE} alt="" />
          <div className={styles.heroBlend} />
        </div>
        <div className={`${styles.heroFrame} shell`}>
          <div className={styles.heroCopy}>
            <p className={styles.kicker}>CHOOVIE RENTALS</p>
            <h1 id="home-hero-title" className={styles.heroTitle}>
              4K Blu-ray &amp; DVD
              <br />
              Rentals by Mail
            </h1>
            <p className={styles.lede}>
              Start a Choovie subscription to rent thousands of Blu-ray, 4K Ultra HD, and DVD movies. No late fees. Shipped fast to your door.
            </p>
            <div>
              <a href="#featured-movies" className="btn">
                Explore <Arrow />
              </a>
            </div>
          </div>
        </div>
      </section>

      <section className={styles.benefits} aria-label="Rental benefits">
        <div className={`${styles.benefitsInner} shell`}>
          {BENEFITS.map((benefit) => (
            <p key={benefit.label} className={styles.benefit}>
              {benefit.icon}
              {benefit.label}
            </p>
          ))}
        </div>
      </section>

      <section id="featured-movies" className={`${styles.section} shell ${styles.rise}`} aria-labelledby="featured-movies-title">
        <div className={styles.intro}>
          <div className={styles.introCopy}>
            <p className={styles.eyebrow}>EXPLORE THE COLLECTION</p>
            <h2 id="featured-movies-title" className={styles.heading}>
              Featured new release movies
            </h2>
            <p className={styles.body}>
              Experience the thrill of movie nights with Choovie Rentals! Dive into our vast collection, where you can effortlessly rent the latest releases or timeless classics. Elevate your entertainment at the click of a button. Movie magic awaits — rent with Choovie and let the cinematic adventure begin!
            </p>
          </div>
          <Link href="/product-type/movies" className="btn-outline">
            See All Movies <Arrow />
          </Link>
        </div>
        {movies.length > 0 ? (
          <div className={styles.movies}>
            {movies.map((movie) => <TitleCard key={movie.slug} title={movie} />)}
          </div>
        ) : (
          <div className={styles.emptyMovies} role={catalogUnavailable ? "alert" : undefined}>
            <h3>{catalogUnavailable ? "Featured movies are temporarily unavailable" : "No featured movies yet"}</h3>
            <p>{catalogUnavailable ? "We could not load the featured movies. Please try again in a moment." : "The movie catalog is empty right now."}</p>
            {catalogUnavailable ? (
              <a href="/" className="btn">Try again</a>
            ) : (
              <Link href="/product-type/movies" className="btn">Browse movies</Link>
            )}
          </div>
        )}
      </section>

      <section className={`${styles.section} ${styles.shows}`} aria-labelledby="featured-shows-title">
        <div className={`${styles.showsInner} shell ${styles.rise}`}>
          <div className={styles.intro}>
            <div className={styles.introCopy}>
              <p className={styles.eyebrow}>YOUR NEXT GREAT WATCH</p>
              <h2 id="featured-shows-title" className={styles.heading}>
                Featured new release shows
              </h2>
              <p className={styles.body}>
                Unlock a world of endless entertainment with Choovie Rentals! Now, binge-watch your favorite shows on your terms. From gripping dramas to hilarious comedies, our extensive collection of TV series is just a click away. Elevate your TV time with Choovie Rentals — where every episode is a new adventure!
              </p>
            </div>
            <Link href="/product-type/tv-shows" className="btn-outline">
              See All Shows <Arrow />
            </Link>
          </div>
          <div className={styles.showList}>
            {FEATURED_SHOWS.map((show) => (
              <Link key={show.title} href={showHref(show.title)} className={styles.show}>
                <span className={styles.showArt}>
                  <img src={show.src} alt="" />
                </span>
                <span className={styles.showCopy}>
                  <p className={styles.showTitle}>{show.title}</p>
                  {show.subtitle ? <p className={styles.showMeta}>{show.subtitle}</p> : null}
                  <span className={styles.showArrow}>
                    <Arrow />
                  </span>
                </span>
              </Link>
            ))}
          </div>
        </div>
      </section>

      <section className={styles.band} aria-labelledby="subscribe-band-title">
        <div className={`${styles.bandInner} shell`}>
          <div className={styles.bandCopy}>
            <h2 id="subscribe-band-title" className={styles.bandTitle}>
              Choovie Rentals. Your Gateway to Cinematic Bliss!
            </h2>
            <p className={styles.bandBody}>Discover the Magic of Cinema mailed directly to your door with Choovie Rentals.</p>
          </div>
          <Link href="/subscribe" className={`btn ${styles.bandLink}`}>
            Subscribe <Arrow />
          </Link>
        </div>
      </section>

      <section className={`${styles.section} shell`} aria-labelledby="home-faq-title">
        <div className={styles.intro}>
          <div className={styles.introCopy}>
            <p className={styles.eyebrow}>HERE TO HELP</p>
            <h2 id="home-faq-title" className={styles.heading}>
              Frequently asked questions
            </h2>
            <p className={styles.body}>
              Have a question? We are here to help. In case you didn’t manage to find what you are looking for, send us a question.
            </p>
          </div>
          <Link href="/faq" className="btn-outline">
            See All FAQ <Arrow />
          </Link>
        </div>
        <HomeFaq />
      </section>
    </>
  );
}
