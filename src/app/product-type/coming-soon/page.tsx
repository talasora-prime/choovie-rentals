import { Catalog } from "@/components/catalog/Catalog";
import type { RawSearchParams } from "@/lib/catalog/url";
import { pageMeta } from "@/lib/seo";

export const metadata = pageMeta({
  title: "Coming soon",
  description: "Discs on their way to our shelf, with their release dates.",
  path: "/product-type/coming-soon",
});

export default function Page({ searchParams }: { searchParams: Promise<RawSearchParams> }) {
  return <Catalog section="coming-soon" searchParams={searchParams} />;
}
