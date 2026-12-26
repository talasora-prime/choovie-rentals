import type { Metadata } from "next";
import { Catalog } from "@/components/catalog/Catalog";
import type { RawSearchParams } from "@/lib/catalog/url";

export const metadata: Metadata = {
  title: "TV shows",
  description: "Rent TV seasons on disc by mail, one disc at a time or a whole season.",
  alternates: { canonical: "/product-type/tv-shows" },
};

export default function Page({ searchParams }: { searchParams: Promise<RawSearchParams> }) {
  return <Catalog section="shows" searchParams={searchParams} />;
}
