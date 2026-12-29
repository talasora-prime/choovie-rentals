import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Pager, SearchForm, StaffHead, Status, Table, Tabs } from "@/components/staff/parts";
import { FocusSearch } from "@/components/staff/titles/FocusSearch";
import { partOf, StockLine } from "@/components/staff/titles/Stock";
import "@/components/staff/titles/titles.css";
import { ButtonLink } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/Notice";
import { Poster } from "@/components/ui/Poster";
import { FORMAT_LABEL, FORMATS } from "@/lib/catalog/types";
import { FORMAT_SLUG } from "@/lib/catalog/url";
import { normalizeDiscCode } from "@/lib/rentals/codes";
import { requireStaff } from "@/lib/staff/access";
import { listHref, one, pageOf, pick, type Search } from "@/lib/staff/paging";
import { LOW_STOCK, searchTitles, TITLE_FILTERS, type TitleFilter } from "@/lib/staff/stock";
import { titleOfCode } from "@/lib/staff/titles";

export const metadata: Metadata = { title: "Titles and stock" };

const PATH = "/staff/titles";
const TABS: Record<TitleFilter, string> = {
  all: "All", movies: "Movies", shows: "Shows", "none-left": "None left", low: "Low", problems: "Damaged or lost", preview: "Preview data", "coming-soon": "Coming soon", hidden: "Hidden",
};

export default async function TitlesPage({ searchParams }: { searchParams: Promise<Search> }) {
  await requireStaff();
  const search = await searchParams;
  const q = one(search, "q");
  // A scanned label goes straight to its copy.
  const code = normalizeDiscCode(q);
  const slug = code ? await titleOfCode(code) : null;
  if (slug) redirect(`${PATH}/${slug}?copy=${code}`);
  const show = pick(search, "show", TITLE_FILTERS);
  const format = FORMATS.find((value) => FORMAT_SLUG[value] === one(search, "format")) ?? null;
  const lowFirst = one(search, "sort") === "low";
  const list = await searchTitles(q, show, pageOf(search), { format, lowFirst });
  return (
    <>
      <StaffHead title="Titles and stock" action={<ButtonLink size="sm" look="primary" href="/staff/titles/new">Add a title</ButtonLink>}>Scan a disc code to open its copy, or search by name.</StaffHead>
      <SearchForm path={PATH} search={search} label="Name or disc code" keep={["show", "format", "sort"]} />
      <FocusSearch />
      <Tabs path={PATH} search={search} name="show" current={show} tabs={(Object.keys(TABS) as TitleFilter[]).map((value) => ({ value, label: TABS[value] }))} />
      <div className="cat-options">
        <ul aria-label="Format">
          <li className="st-dim" aria-hidden="true">Format</li>
          <li><Link href={listHref(PATH, search, { format: null })} prefetch={false} aria-current={format ? undefined : "true"}>All</Link></li>
          {FORMATS.map((value) => (
            <li key={value}><Link href={listHref(PATH, search, { format: FORMAT_SLUG[value] })} prefetch={false} aria-current={format === value ? "true" : undefined}>{FORMAT_LABEL[value]}</Link></li>
          ))}
        </ul>
        <ul aria-label="Order">
          <li className="st-dim" aria-hidden="true">Order</li>
          <li><Link href={listHref(PATH, search, { sort: null })} prefetch={false} aria-current={lowFirst ? undefined : "true"}>By name</Link></li>
          <li><Link href={listHref(PATH, search, { sort: "low" })} prefetch={false} aria-current={lowFirst ? "true" : undefined}>Lowest stock first</Link></li>
        </ul>
      </div>
      {list.rows.length === 0 ? (
        <EmptyState title={q ? `No titles match "${q}"` : "No titles here"} action={<Link className="st-link" href={PATH}>Show all titles</Link>}>
          {code ? `${code} is not a code of ours. Scan it again, or look for the title by name.` : q ? "Check the spelling, or look in all titles." : "No title fits this filter right now."}
        </EmptyState>
      ) : (
        <Table label="Titles" head={["Title", "On the shelf", { text: "Notes", className: "st-wide" }]}>
          {list.rows.map((title) => (
            <tr key={title.id} className="cat-row">
              <td>
                <div className="cat-name">
                  <Poster posterKey={title.posterKey} color={title.posterColor} alt="" sizes="34px" />
                  <div>
                    <Link className="st-link" href={`${PATH}/${title.slug}`} prefetch={false}>{title.name}</Link>
                    <small>{[title.year, partOf(title)].filter(Boolean).join(", ")}</small>
                  </div>
                </div>
              </td>
              <td><StockLine discs={title.discs} low={LOW_STOCK} soon={title.comingSoon} /></td>
              <td className="st-wide"><Notes title={title} /></td>
            </tr>
          ))}
        </Table>
      )}
      <Pager path={PATH} search={search} list={list} what={["title", "titles"]} />
    </>
  );
}

function Notes({ title }: { title: { hidden: boolean; comingSoon: boolean; posterKey: string | null; discs: { previewData: boolean }[] } }) {
  const notes = [title.hidden && "Hidden", title.comingSoon && "Coming soon", !title.posterKey && "No poster, not in the shop", title.discs.some((disc) => disc.previewData) && "Preview data"].filter(Boolean);
  return notes.length ? <Status tone={title.hidden || !title.posterKey ? "warn" : "plain"}>{notes.join(", ")}</Status> : null;
}
