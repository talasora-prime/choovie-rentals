import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Catalog } from "@/components/catalog/Catalog";
import { SEARCH } from "@/components/site/nav";
import { catalogSearch, parseCatalogQuery, type RawSearchParams } from "@/lib/catalog/url";

export const metadata: Metadata = {
  title: "Movies",
  description: "Rent movies on 4K UHD, Blu-ray and DVD by mail. Filter by format, sound, genre, label and decade.",
  alternates: { canonical: "/product-type/movies" },
};

export default async function Page({ searchParams }: { searchParams: Promise<RawSearchParams> }) {
  const params = await searchParams;
  // Old search links pointed here and looked through everything. They still do.
  if (params.s) redirect(`${SEARCH}${catalogSearch(parseCatalogQuery("all", params), params.view === "list" ? "list" : "grid")}`);
  return <Catalog section="movies" searchParams={searchParams} />;
}
