import { eq } from "drizzle-orm";
import { db } from "@/db";
import { titles } from "@/db/schema";
import { remember } from "./cache";
import { findOldLink, linkIndex, wordsOfLink, type LinkIndex } from "./old-links";

const index = () =>
  remember("link-titles", 30, async (): Promise<LinkIndex> => {
    const rows = await db()
      .select({ slug: titles.slug, name: titles.name, kind: titles.kind, year: titles.year, seasonNumber: titles.seasonNumber, discNumber: titles.discNumber, hidden: titles.hidden, posterKey: titles.posterKey })
      .from(titles);
    return linkIndex(rows.map(({ hidden, posterKey, ...row }) => ({ ...row, listed: !hidden && posterKey !== null })));
  });

/**
 * For src/proxy.ts: where a product address should go. `slug` is our address when an old one surely means that title,
 * `words` fill the search field when we don't know it. Both empty for our own addresses, and when the database is away.
 */
export async function lookUpProduct(slug: string): Promise<{ slug?: string; words?: string }> {
  try {
    const known = await index();
    if (known.slugs.has(slug)) return {};
    const target = findOldLink(slug, known);
    if (!target) return { words: wordsOfLink(slug) };
    // Staff may have added a title with exactly this address since the list was read. A permanent redirect must not hide it.
    const [added] = await db().select({ id: titles.id }).from(titles).where(eq(titles.slug, slug)).limit(1);
    return added ? {} : { slug: target };
  } catch {
    return {}; // The page itself reports a database that is away.
  }
}
