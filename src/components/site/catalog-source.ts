import { eq } from "drizzle-orm";
import { db } from "@/db";
import { titles } from "@/db/schema";
import { remember } from "@/lib/catalog/cache";

/** TMDB asks for a credit line wherever its data is shown. */
export function hasTmdbTitles(): Promise<boolean> {
  return remember("tmdb", 600, async () => (await db().select({ id: titles.id }).from(titles).where(eq(titles.source, "tmdb")).limit(1)).length > 0).catch(() => false);
}
