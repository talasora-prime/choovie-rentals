// Titles, sharing and search engines. Server side only. Use pageMeta() on every page and titleMeta() on a title page.
import type { Metadata } from "next";
import { FORMAT_LABEL, type TitleDetail } from "@/lib/catalog/types";
import { posterUrl } from "@/lib/media";

export const SITE_NAME = "Choovie Rentals";
const SITE_TITLE = "Choovie Rentals: 4K UHD, Blu-ray and DVD rentals by mail";
const SITE_DESCRIPTION = "Rent 4K UHD, Blu-ray and DVD discs by mail with a monthly plan. Shipping included both ways.";
const SHARE_IMAGE = { url: "/opengraph-image.jpg", width: 1200, height: 630, alt: "The Choovie logo above a row of movie posters" };

/** Our own address without a slash at the end, from APP_URL. Never from the request. */
export function siteUrl(): string {
  const raw = process.env.APP_URL?.trim() ?? "";
  const url = URL.canParse(raw) ? new URL(raw) : null;
  return url && /^https?:$/.test(url.protocol) ? url.origin : "http://localhost:3000";
}

/** This site is a preview on another domain. Search engines stay out until the owner sets SITE_INDEXABLE=1. */
export function isIndexable(): boolean {
  return process.env.SITE_INDEXABLE === "1";
}

/** For the root layout. Use it inside generateMetadata(), so the switch is read when the page is asked for. */
export function rootMetadata(): Metadata {
  return {
    metadataBase: new URL(siteUrl()),
    title: { default: SITE_TITLE, template: `%s | ${SITE_NAME}` },
    description: SITE_DESCRIPTION,
    applicationName: SITE_NAME,
    robots: isIndexable() ? { index: true, follow: true } : { index: false, follow: false },
    openGraph: { siteName: SITE_NAME, type: "website", locale: "en_US", url: "/", title: SITE_TITLE, description: SITE_DESCRIPTION, images: [SHARE_IMAGE] },
    twitter: { card: "summary_large_image" },
  };
}

type Page = {
  /** Without the site name: the layout adds it. Leave it out on the home page. */
  title?: string;
  description?: string;
  /** Path only, such as "/faq". Leave out filters, sorting and page numbers. */
  path: string;
  /** Cart, checkout, account, queue and staff pages: never in a search engine. */
  personal?: boolean;
};

/** Metadata for one page: title, description, canonical address and sharing. It never turns indexing on. */
export function pageMeta({ title, description = SITE_DESCRIPTION, path, personal = false }: Page): Metadata {
  return {
    ...(title ? { title } : {}),
    description,
    alternates: { canonical: path },
    openGraph: { siteName: SITE_NAME, type: "website", locale: "en_US", url: path, title: title ?? SITE_TITLE, description, images: [SHARE_IMAGE] },
    ...(personal ? { robots: { index: false, follow: false } } : {}),
  };
}

function shorten(text: string, max = 155): string {
  if (text.length <= max) return text;
  return `${text.slice(0, text.lastIndexOf(" ", max - 1)).replace(/[\s,.;:-]+$/, "")}…`;
}

const listOf = (words: string[]) => new Intl.ListFormat("en-US", { type: "conjunction" }).format(words);

const fullName = (title: TitleDetail) => (title.discLabel ? `${title.name}, ${title.discLabel}` : title.name);

/** Metadata for /product/<slug>, with the poster as the shared picture. */
export function titleMeta(title: TitleDetail): Metadata {
  const formats = listOf(title.discs.map((disc) => FORMAT_LABEL[disc.format]));
  const name = title.year && !title.discLabel ? `${fullName(title)} (${title.year})` : fullName(title);
  const heading = formats ? `${name} on ${formats}` : name;
  const description = shorten(title.synopsis ?? `Rent ${name} by mail with a Choovie plan. Shipping included both ways.`);
  const path = `/product/${title.slug}`;
  const image = { url: posterUrl(title.posterKey, 780), width: 780, height: 1170, alt: `Poster of ${title.name}` };
  return {
    title: heading,
    description,
    alternates: { canonical: path },
    openGraph: { siteName: SITE_NAME, type: title.kind === "show" ? "video.tv_show" : "video.movie", locale: "en_US", url: path, title: heading, description, images: [image] },
    twitter: { card: "summary", title: heading, description, images: [image] },
  };
}

const people = (names: string[]) => names.map((name) => ({ "@type": "Person", name }));

/** Structured data for a title. Only facts we have: no rating stars, no price, no stock. */
export function titleJsonLd(title: TitleDetail): Record<string, unknown> {
  const directors = (title.director ?? "").split(",").map((name) => name.trim()).filter(Boolean);
  return {
    "@context": "https://schema.org",
    "@type": title.kind === "show" ? "TVSeries" : "Movie",
    name: title.name,
    url: `${siteUrl()}/product/${title.slug}`,
    image: siteUrl() + posterUrl(title.posterKey, 780),
    ...(title.synopsis ? { description: title.synopsis } : {}),
    ...(title.kind === "movie" && title.year ? { datePublished: String(title.year) } : {}),
    ...(title.genres.length ? { genre: title.genres } : {}),
    ...(title.rating ? { contentRating: title.rating } : {}),
    ...(title.kind === "movie" && title.runtimeMinutes ? { duration: `PT${title.runtimeMinutes}M` } : {}),
    ...(directors.length ? { director: people(directors) } : {}),
    ...(title.cast.length ? { actor: people(title.cast) } : {}),
  };
}

/** Plain text answers only. */
export function faqJsonLd(items: { question: string; answer: string }[]): Record<string, unknown> {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: items.map((item) => ({ "@type": "Question", name: item.question, acceptedAnswer: { "@type": "Answer", text: item.answer } })),
  };
}
