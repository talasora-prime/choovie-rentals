import { Catalog } from "@/components/catalog/Catalog";
import { Seasons } from "@/components/catalog/Seasons";
import type { RawSearchParams } from "@/lib/catalog/url";
import { pageMeta } from "@/lib/seo";

export const metadata = pageMeta({
  title: "TV shows",
  description: "Rent TV seasons on disc by mail, one disc at a time or a whole season.",
  path: "/product-type/tv-shows",
});

export default function Page({ searchParams }: { searchParams: Promise<RawSearchParams> }) {
  return <Catalog section="shows" searchParams={searchParams} grid={Seasons} />;
}
