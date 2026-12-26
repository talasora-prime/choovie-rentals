import Link from "next/link";
import type { CatalogQuery } from "@/lib/catalog/types";
import { hrefOf, type View } from "./state";

/** 1 … 4 5 6 … 12 */
export function pageNumbers(page: number, last: number): (number | null)[] {
  const near = [1, page - 1, page, page + 1, last].filter((n) => n >= 1 && n <= last);
  const list = [...new Set(near)].sort((a, b) => a - b);
  return list.flatMap((n, index) => {
    const gap = n - (list[index - 1] ?? n - 1);
    return gap === 2 ? [n - 1, n] : gap > 2 ? [null, n] : [n];
  });
}

export function Pages({ path, query, view, page, pageCount }: { path: string; query: CatalogQuery; view: View; page: number; pageCount: number }) {
  if (pageCount < 2) return null;
  const to = (n: number) => hrefOf(path, { ...query, page: n }, view);
  return (
    <nav className="cat-pages" aria-label="Pages">
      {page > 1 ? <Link href={to(page - 1)} prefetch={false} rel="prev">Previous</Link> : null}
      <ol>
        {pageNumbers(page, pageCount).map((n, index) => (
          <li key={n ?? `gap-${index}`}>{n === null ? <span aria-hidden="true">…</span> : <Link href={to(n)} prefetch={false} aria-label={`Page ${n}`} aria-current={n === page ? "page" : undefined}>{n}</Link>}</li>
        ))}
      </ol>
      {page < pageCount ? <Link href={to(page + 1)} prefetch={false} rel="next">Next</Link> : null}
    </nav>
  );
}
