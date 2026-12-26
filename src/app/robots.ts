import type { MetadataRoute } from "next";
import { isIndexable, siteUrl } from "@/lib/seo";

// Read the switch when asked, not when the site is built.
export const dynamic = "force-dynamic";

export default function robots(): MetadataRoute.Robots {
  if (!isIndexable()) return { rules: { userAgent: "*", disallow: "/" } };
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/api/", "/cart", "/checkout", "/my-account", "/movie-que", "/staff"] },
    sitemap: `${siteUrl()}/sitemap.xml`,
  };
}
