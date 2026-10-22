import { search, titlesCollection } from "./search";
import { searchTitles, findTitle, titles } from "./catalog";

export type Suggestion = { slug: string; name: string; url: string; poster: [string, string] };
export type SuggestResult = { items: Suggestion[]; total: number };

const NEUTRAL: [string, string] = ["#2a2552", "#0b0826"];

const toSuggestion = (slug: string, name: string): Suggestion => ({
  slug,
  name,
  url: `/product/${slug}`,
  // Typesense documents carry no poster yet, so borrow the sample catalog's stand-in when the slug matches.
  poster: findTitle(slug)?.poster ?? NEUTRAL,
});

/**
 * Typesense when it is configured. With no API key (a workstation before docker compose is up)
 * it filters the sample catalog instead. A configured Typesense that fails throws, so the
 * header shows its error state instead of hiding an outage.
 */
export async function suggest(q: string, limit = 5): Promise<SuggestResult> {
  if (!process.env.TYPESENSE_API_KEY) {
    const hits = searchTitles(q);
    return { items: hits.slice(0, limit).map((t) => toSuggestion(t.slug, t.name)), total: hits.length };
  }
  const res = await search()
    .collections(titlesCollection.name)
    .documents()
    .search({ q, query_by: "name", prefix: true, num_typos: 1, per_page: limit });
  const items = (res.hits ?? []).map((h) => {
    const d = h.document as { slug: string; name: string };
    return toSuggestion(d.slug, d.name);
  });
  return { items, total: res.found ?? items.length };
}

export { titles };
