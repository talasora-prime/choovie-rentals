import type { MetadataRoute } from "next";
import { and, asc, eq, isNotNull } from "drizzle-orm";
import { db } from "@/db";
import { titles } from "@/db/schema";
import { isIndexable, siteUrl } from "@/lib/seo";

export const dynamic = "force-dynamic";

const PAGES = ["/", "/product-type/movies", "/product-type/tv-shows", "/product-type/coming-soon", "/subscribe", "/20off", "/faq", "/terms-and-conditions", "/privacy-policy"];

/** Empty on a preview, like robots.txt. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  if (!isIndexable()) return [];
  const listed = await db()
    .select({ slug: titles.slug, updatedAt: titles.updatedAt })
    .from(titles)
    .where(and(eq(titles.hidden, false), isNotNull(titles.posterKey)))
    .orderBy(asc(titles.slug));
  return [
    ...PAGES.map((path) => ({ url: siteUrl() + path })),
    ...listed.map((title) => ({ url: `${siteUrl()}/product/${title.slug}`, lastModified: title.updatedAt })),
  ];
}
