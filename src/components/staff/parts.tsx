// Small parts every staff list uses. All of them work without scripts.
import Link from "next/link";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/Button";
import { TextField } from "@/components/ui/Field";
import { ChevronIcon, type StaffIcon } from "./icons";
import { code128 } from "@/lib/staff/barcode";
import { listHref, one, type Page, type Search } from "@/lib/staff/paging";

export type Crumb = { href: string; label: string };

/** `trail`: the pages above this one, the highest first. */
export function StaffHead({ title, children, action, trail = [] }: { title: ReactNode; children?: ReactNode; action?: ReactNode; trail?: Crumb[] }) {
  return (
    <div className="st-head">
      {trail.length ? (
        <nav aria-label="Where you are" className="st-trail st-noprint">
          <ol>{trail.map(({ href, label }) => <li key={href}><Link href={href} prefetch={false}>{label}</Link><ChevronIcon size={16} /></li>)}</ol>
        </nav>
      ) : null}
      <h1>{title}</h1>
      {action}
      {children ? <p>{children}</p> : null}
    </div>
  );
}

export type Tone = "plain" | "good" | "warn" | "bad";
/** `icon` stands in the place of the dot, for a state that has a sign of its own. */
export const Status = ({ tone = "plain", icon: Icon, children }: { tone?: Tone; icon?: StaffIcon; children: ReactNode }) => (
  <span className={`st-status st-status-${tone}${Icon ? " st-status-sign" : ""}`}>{Icon ? <Icon size={18} /> : null}{children}</span>
);

/** Filter tabs. The choice lives in the URL under `name`; the first tab is the plain address. */
export function Tabs({ path, search, name, current, tabs }: { path: string; search: Search; name: string; current: string; tabs: { value: string; label: string; count?: number }[] }) {
  return (
    <nav aria-label="Filter">
      <ul className="st-tabs">
        {tabs.map(({ value, label, count }, index) => (
          <li key={value}>
            <Link href={listHref(path, search, { [name]: index === 0 ? null : value })} prefetch={false} aria-current={value === current ? "page" : undefined}>
              {label}
              {count === undefined ? null : <span>{count}</span>}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** A plain GET form, so a search can be shared and the Back button works. `keep` names other filters to carry along. */
export function SearchForm({ path, search, label, hint, keep = [] }: { path: string; search: Search; label: string; hint?: string; keep?: string[] }) {
  const q = one(search, "q");
  return (
    <form action={path} role="search" aria-label={label} className="st-search">
      {keep.map((name) => (one(search, name) ? <input key={name} type="hidden" name={name} value={one(search, name)} /> : null))}
      <TextField key={q} label={label} hint={hint} type="search" name="q" defaultValue={q} autoComplete="off" />
      <Button type="submit">Search</Button>
      {q ? <Link className="st-link" href={listHref(path, search, { q: null })}>Clear</Link> : null}
    </form>
  );
}

export function Pager({ path, search, list, what }: { path: string; search: Search; list: Page<unknown>; what: [one: string, many: string] }) {
  const { page, pages, total } = list;
  return (
    <nav className="st-pager" aria-label="Pages">
      <span className="st-num">{total.toLocaleString("en-US")} {total === 1 ? what[0] : what[1]}{pages > 1 ? `, page ${page} of ${pages}` : ""}</span>
      {page > 1 ? <Link className="st-link" href={listHref(path, search, { page: Math.min(page - 1, pages) })}>Previous page</Link> : null}
      {page < pages ? <Link className="st-link" href={listHref(path, search, { page: page + 1 })}>Next page</Link> : null}
    </nav>
  );
}

/** `cards`: on a phone every row becomes a block, for tables with forms in them. */
export function Table({ label, head, cards = false, children }: { label: string; cards?: boolean; head: (string | { text: string; className?: string })[]; children: ReactNode }) {
  return (
    <div className={cards ? "st-table-wrap st-cards" : "st-table-wrap"} role="region" aria-label={label} tabIndex={0}>
      <table className="st-table">
        <thead>
          <tr>{head.map((cell) => (typeof cell === "string" ? <th key={cell} scope="col">{cell}</th> : <th key={cell.text} scope="col" className={cell.className}>{cell.text}</th>))}</tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

/** Label and value pairs. Empty values are left out. */
export function Facts({ rows }: { rows: [string, ReactNode][] }) {
  return (
    <dl className="st-facts">
      {rows.filter(([, value]) => value !== null && value !== undefined && value !== "").map(([name, value]) => [<dt key={`${name}-dt`}>{name}</dt>, <dd key={name}>{value}</dd>])}
    </dl>
  );
}

/** Code 128 for the scanner. `unit` is the width of the thinnest bar in millimetres, 0.33 reads well. */
export function Barcode({ text, unit = 0.33, height = 11 }: { text: string; unit?: number; height?: number }) {
  const widths = code128(text);
  const total = widths.reduce((sum, width) => sum + width, 0) + 20;
  let x = 10;
  const bars: ReactNode[] = [];
  widths.forEach((width, index) => {
    if (index % 2 === 0) bars.push(<rect key={x} x={x} y={0} width={width} height={10} />);
    x += width;
  });
  return (
    <svg className="st-barcode" role="img" aria-label={`Barcode ${text}`} viewBox={`0 0 ${total} 10`} preserveAspectRatio="none" shapeRendering="crispEdges" style={{ width: `${(total * unit).toFixed(1)}mm`, height: `${height}mm`, background: "#fff" }}>
      {bars}
    </svg>
  );
}
