import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Barcode, StaffHead } from "@/components/staff/parts";
import { PrintButton } from "@/components/staff/PrintButton";
import "@/components/staff/titles/titles.css";
import { Button } from "@/components/ui/Button";
import { TextField } from "@/components/ui/Field";
import { EmptyState } from "@/components/ui/Notice";
import { FORMAT_LABEL, FORMATS } from "@/lib/catalog/types";
import { FORMAT_SLUG } from "@/lib/catalog/url";
import { normalizeDiscCode } from "@/lib/rentals/codes";
import { requireStaff } from "@/lib/staff/access";
import type { Search } from "@/lib/staff/paging";
import { readTitle } from "@/lib/staff/stock";
import { codeLabels, MOST_LABELS } from "@/lib/staff/titles";

export const metadata: Metadata = { title: "Code labels" };

const PER_SHEET = 30;
const raw = (search: Search, key: string) => { const value = search[key]; return (Array.isArray(value) ? value[0] : value) ?? ""; };

export default async function LabelsPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<Search> }) {
  await requireStaff();
  const [{ slug }, search] = [await params, await searchParams];
  const title = await readTitle(slug);
  if (!title) notFound();
  // Not `one()`: fifty codes are longer than a search text.
  const only = raw(search, "only").split(",").flatMap((code) => normalizeDiscCode(code) ?? []).slice(0, MOST_LABELS);
  const format = FORMATS.find((value) => FORMAT_SLUG[value] === raw(search, "format")) ?? null;
  const used = Math.min(PER_SHEET - 1, Math.max(0, Math.floor(Number(raw(search, "used")) || 0)));
  const labels = raw(search, "only") && !only.length ? [] : await codeLabels(slug, { codes: only, format });
  const places = [...Array.from({ length: used }, () => null), ...labels];
  const sheets = Array.from({ length: Math.ceil(places.length / PER_SHEET) }, (_, index) => places.slice(index * PER_SHEET, (index + 1) * PER_SHEET));
  return (
    <>
      <div className="st-noprint">
        <StaffHead trail={[{ href: "/staff/titles", label: "Titles and stock" }, { href: `/staff/titles/${slug}`, label: title.name }]} title={labels.length === 1 ? "1 code label" : `${labels.length} code labels`} action={labels.length ? <PrintButton>{sheets.length === 1 ? "Print 1 sheet" : `Print ${sheets.length} sheets`}</PrintButton> : null}>
          For label sheets with 30 labels of 1 x 2 5/8 inch, such as Avery 5160. Print at 100% on Letter paper, without margins. Scan one label before you stick the rest.
        </StaffHead>
        {labels.length ? (
          <form className="st-search" action={`/staff/titles/${slug}/labels`}>
            {only.length ? <input type="hidden" name="only" value={only.join(",")} /> : null}
            {format ? <input type="hidden" name="format" value={FORMAT_SLUG[format]} /> : null}
            <TextField label="Labels already used on the first sheet" name="used" type="number" inputMode="numeric" min={0} max={PER_SHEET - 1} defaultValue={used} />
            <Button type="submit" size="sm">Move the start</Button>
          </form>
        ) : (
          <EmptyState title="No labels to print">This title has no copies with these codes. Add copies first.</EmptyState>
        )}
      </div>
      {labels.length ? (
        <div className="cat-sheets" role="region" aria-label="Label sheets" tabIndex={0}>
          {sheets.map((sheet, index) => (
            <div key={index} className="cat-sheet">
              {sheet.map((label, place) =>
                label ? (
                  <div key={label.code} className="cat-label">
                    <b>{label.name}</b>
                    <Barcode text={label.code} height={9} />
                    <strong>{label.code}</strong>
                    <span>{[FORMAT_LABEL[label.format], label.part].filter(Boolean).join(", ")}</span>
                  </div>
                ) : <div key={`used-${place}`} />,
              )}
            </div>
          ))}
        </div>
      ) : null}
    </>
  );
}
