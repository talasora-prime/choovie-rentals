import type { ReactNode } from "react";
import "./doc.css";

export type TocItem = { id: string; label: string };

function TocList({ items, numbered }: { items: TocItem[]; numbered: boolean }) {
  const List = numbered ? "ol" : "ul";
  return (
    <List>
      {items.map((item, index) => (
        <li key={item.id}>
          <a href={`#${item.id}`}>
            {numbered ? <span className="doc-toc-n">{index + 1}.</span> : null}
            <span>{item.label}</span>
          </a>
        </li>
      ))}
    </List>
  );
}

/** A page to read: heading, contents list, text. The contents fold away on a phone and stay in view on a wide screen. */
export function DocPage({ title, intro, toc, numbered = false, children }: { title: string; intro?: ReactNode; toc: TocItem[]; numbered?: boolean; children: ReactNode }) {
  return (
    <div className="ui-wrap doc">
      <div className="doc-head">
        <h1 className="ui-h1">{title}</h1>
        {intro}
      </div>
      <div className="doc-body">
        <details className="doc-toc doc-toc-small">
          <summary>On this page</summary>
          <nav aria-label="On this page"><TocList items={toc} numbered={numbered} /></nav>
        </details>
        <nav className="doc-toc doc-toc-wide" aria-labelledby="doc-toc-title">
          <h2 id="doc-toc-title" className="ui-h3">On this page</h2>
          <TocList items={toc} numbered={numbered} />
        </nav>
        <div className="doc-main">{children}</div>
      </div>
    </div>
  );
}
