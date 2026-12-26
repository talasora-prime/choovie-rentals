import type { Metadata } from "next";
import Form from "next/form";
import { Catalog } from "@/components/catalog/Catalog";
import { SEARCH } from "@/components/site/nav";
import type { RawSearchParams } from "@/lib/catalog/url";
import "@/components/search/search.css";

export const metadata: Metadata = { title: "Search", robots: { index: false } };

export default async function Page({ searchParams }: { searchParams: Promise<RawSearchParams> }) {
  const { s } = await searchParams;
  const words = (Array.isArray(s) ? s[0] : s) ?? "";
  return (
    <>
      <Form action={SEARCH} role="search" className="ui-wrap search-page-wrap">
        <div className="search-page">
          <span className="ui-control"><input key={words} type="search" name="s" defaultValue={words} maxLength={100} aria-label="Search movies and shows" placeholder="Search movies and shows" /></span>
          <button className="ui-btn ui-btn-secondary">Search</button>
        </div>
      </Form>
      <Catalog section="all" searchParams={searchParams} />
    </>
  );
}
