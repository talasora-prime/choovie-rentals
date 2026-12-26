import Link from "next/link";
import type { ReactNode } from "react";
import { hrefOf } from "@/components/catalog/state";
import { inStock, plural, splitDiscLabel } from "@/components/site/format";
import { MOVIES, SHOWS } from "@/components/site/nav";
import type { TitleCard, TitleDetail } from "@/lib/catalog/types";
import { parseCatalogQuery } from "@/lib/catalog/url";
import { reviewsLink } from "./trailer";

export function TitleFacts({ title }: { title: TitleDetail }) {
  const path = title.kind === "show" ? SHOWS : MOVIES;
  const all = parseCatalogQuery(title.kind === "show" ? "shows" : "movies", {});
  const reviews = reviewsLink(title.reviewsUrl);
  const facts: [string, ReactNode][] = [];
  if (title.director) facts.push([title.director.includes(",") ? "Directors" : "Director", title.director]);
  if (title.cast.length) facts.push(["Cast", title.cast.join(", ")]);
  if (title.genres.length) {
    facts.push(["Genre", title.genres.map((genre, index) => <span key={genre}>{index ? ", " : ""}<Link href={hrefOf(path, { ...all, genres: [genre] }, "grid")} prefetch={false}>{genre}</Link></span>)]);
  }
  if (title.label) facts.push(["Label", <Link key="label" href={hrefOf(path, { ...all, labels: [title.label] }, "grid")} prefetch={false}>{title.label}</Link>]);
  if (reviews) facts.push(["Reviews", <a key="reviews" href={reviews.href} target="_blank" rel="noopener noreferrer">Read reviews on {reviews.site}<span className="sr-only"> (opens a new tab)</span></a>]);
  if (!facts.length) return null;
  return <dl className="ui-wrap title-more">{facts.map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}</dl>;
}

const place = (disc: TitleCard) => {
  const { season, order } = splitDiscLabel(disc.discLabel);
  return Number(season.replace(/\D/g, "")) * 1000 + order;
};

/** Every disc of the show, season by season, with this one marked. */
export function AllDiscs({ title, siblings }: { title: TitleCard; siblings: TitleCard[] }) {
  const seasons = new Map<string, TitleCard[]>();
  for (const disc of [title, ...siblings].sort((a, b) => place(a) - place(b))) {
    const { season } = splitDiscLabel(disc.discLabel);
    seasons.set(season, [...(seasons.get(season) ?? []), disc]);
  }
  return (
    <section className="ui-wrap title-others" aria-labelledby="others">
      <h2 id="others" className="ui-h2">All discs of {title.name}</h2>
      {[...seasons].map(([season, discs]) => (
        <div key={season}>
          <h3>{season || "Discs"}<small>{plural(discs.length, "disc")}</small></h3>
          <ul>
            {discs.map((disc) => (
              <li key={disc.slug}>
                <Link href={`/product/${disc.slug}`} prefetch={false} aria-current={disc.slug === title.slug ? "page" : undefined}>
                  {splitDiscLabel(disc.discLabel).disc || disc.name}
                  <small>{disc.comingSoon ? "Coming soon" : inStock(disc) ? "In stock" : "Out of stock"}</small>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}
