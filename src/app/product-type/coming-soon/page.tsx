import type { Metadata } from "next";
import { Catalog } from "@/components/catalog/Catalog";
import type { RawSearchParams } from "@/lib/catalog/url";

export const metadata: Metadata = {
  title: "Coming soon",
  description: "Discs on their way to our shelf, with their release dates.",
  alternates: { canonical: "/product-type/coming-soon" },
};

export default function Page({ searchParams }: { searchParams: Promise<RawSearchParams> }) {
  return <Catalog section="coming-soon" searchParams={searchParams} />;
}
