"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useOptimistic, useRef, useState, useTransition, type ReactNode } from "react";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { plural } from "@/components/site/format";
import type { CatalogFacets, CatalogQuery, CatalogSort } from "@/lib/catalog/types";
import { Filters } from "./Filters";
import { chipsOf, clearAll, hrefOf, SORT_LABEL, sortsFor, type View } from "./state";

type Props = { path: string; title: string; noun: string; query: CatalogQuery; view: View; total: number; facets: CatalogFacets; children: ReactNode };

/**
 * Filters, sorting and views around a list the server renders. Every control is also a link or part of a GET form,
 * so the page works before this script runs. Old results stay, dimmed, until the new ones are here.
 */
export function Browser({ path, title, noun, query: shown, view, total, facets, children }: Props) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [query, choose] = useOptimistic(shown);
  const [sheet, setSheet] = useState(false);
  const chipList = useRef<HTMLUListElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const chips = chipsOf(query);

  const go = (next: CatalogQuery, nextView = view) =>
    start(() => {
      choose(next);
      router.push(hrefOf(path, next, nextView), { scroll: false });
    });
  /** The chip that had the focus is gone, so the focus moves to its neighbour. */
  const drop = (next: CatalogQuery, index: number) => {
    go(next);
    requestAnimationFrame(() => {
      const left = chipList.current?.querySelectorAll<HTMLElement>("a") ?? [];
      (left[Math.min(index, left.length - 1)] ?? heading.current)?.focus();
    });
  };
  const count = plural(total, noun);
  const filters = <Filters facets={facets} query={query} onChange={go} />;

  return (
    <div className="ui-wrap cat">
      <form id="catalog" action={path} method="get" hidden>{view === "list" ? <input type="hidden" name="view" value="list" /> : null}{query.q ? <input type="hidden" name="s" value={query.q} /> : null}</form>
      <noscript><style>{".cat-side{display:block!important}.cat-more{display:block!important}.cat-open,.cat-find{display:none!important}"}</style></noscript>

      <header className="cat-head">
        <h1 ref={heading} tabIndex={-1}>{title}</h1>
        <p role="status" className="cat-count">{count}</p>
      </header>

      <div className="cat-bar">
        <a href="#filters" data-stay className="ui-btn ui-btn-secondary ui-btn-sm cat-open" aria-haspopup="dialog" onClick={(event) => { event.preventDefault(); setSheet(true); }}>
          Filters{chips.length ? <b>{chips.length}</b> : null}
        </a>
        <label className="cat-sort">
          <span>Sort by</span>
          <select form="catalog" name="orderby" value={query.sort} onChange={(event) => go({ ...query, sort: event.target.value as CatalogSort, page: 1 })}>
            {sortsFor(query.section).map((sort) => <option key={sort} value={sort}>{SORT_LABEL[sort]}</option>)}
          </select>
        </label>
        <div className="cat-views" role="group" aria-label="View">
          {(["grid", "list"] as const).map((item) => (
            <Link key={item} href={hrefOf(path, query, item)} scroll={false} prefetch={false} aria-current={view === item ? "true" : undefined} aria-label={item === "grid" ? "Posters" : "List"}>
              <svg width="20" height="20" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true"><path d={item === "grid" ? "M2 2h7v7H2zM11 2h7v7h-7zM2 11h7v7H2zM11 11h7v7h-7z" : "M2 3h4v4H2zM8 4h10v2H8zM2 8.5h4v4H2zM8 9.5h10v2H8zM2 14h4v4H2zM8 15h10v2H8z"} /></svg>
            </Link>
          ))}
        </div>
      </div>

      <aside id="filters" className="cat-side" aria-label="Filters">
        {filters}
        <noscript><button form="catalog" className="ui-btn ui-btn-primary ui-btn-block">Show results</button></noscript>
      </aside>

      <div className="cat-main">
        {chips.length ? (
          <ul ref={chipList} className="cat-chips" aria-label="Active filters">
            {chips.map((chip, index) => (
              <li key={chip.key}>
                <Link href={hrefOf(path, chip.without, view)} scroll={false} prefetch={false} data-stay aria-label={`Remove ${chip.label}`} onClick={(event) => { if (event.metaKey || event.ctrlKey) return; event.preventDefault(); drop(chip.without, index); }}>
                  {chip.label}<svg width="12" height="12" viewBox="0 0 12 12" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="m1.5 1.5 9 9m0-9-9 9" /></svg>
                </Link>
              </li>
            ))}
            {chips.length > 1 ? (
              <li><Link href={hrefOf(path, clearAll(query), view)} scroll={false} prefetch={false} data-stay className="cat-clear" onClick={(event) => { if (event.metaKey || event.ctrlKey) return; event.preventDefault(); drop(clearAll(query), 0); }}>Clear all</Link></li>
            ) : null}
          </ul>
        ) : null}
        <div className="cat-results" aria-busy={busy || undefined}>{children}</div>
      </div>

      <Dialog
        open={sheet}
        onClose={() => setSheet(false)}
        look="sheet"
        title="Filters"
        footer={<>
          <Button look="primary" className="flex-1" onClick={() => setSheet(false)}>{total ? `Show ${count}` : "No titles match"}</Button>
          {chips.length ? <Button look="quiet" onClick={() => go(clearAll(query))}>Clear all</Button> : null}
        </>}
      >
        {filters}
      </Dialog>
    </div>
  );
}
