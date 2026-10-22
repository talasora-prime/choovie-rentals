import { findTitle, titles } from "./catalog";
import { findTitles } from "./search";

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

/** Header suggestions. Uses Typesense when TYPESENSE_API_KEY is set, and the sample catalog otherwise. */
export async function suggest(q: string, limit = 5): Promise<SuggestResult> {
  const { items, total } = await findTitles(q, undefined, limit);
  return { items: items.map((title) => toSuggestion(title.slug, title.name)), total };
}

export { titles };
