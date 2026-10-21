"use client";

import { useEffect, useState } from "react";
import { List } from "lucide-react";

export type TocItem = { id: string; label: string };

export function LegalToc({ items }: { items: TocItem[] }) {
  const [active, setActive] = useState(items[0]?.id);

  useEffect(() => {
    const els = items
      .map((i) => document.getElementById(i.id))
      .filter((el): el is HTMLElement => el !== null);

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible[0]) setActive(visible[0].target.id);
      },
      { rootMargin: "-96px 0px -60% 0px" },
    );

    els.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [items]);

  return (
   <nav aria-label="Table of contents" className="max-w-full min-w-0 rounded-xl border border-line bg-panel/90 p-4 lg:p-5">      <div className="mb-3 flex items-center justify-between">
        <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-gold">
          <List size={14} aria-hidden="true" /> Table of contents
        </p>
        <span className="text-[11px] text-muted lg:hidden">Scroll horizontally →</span>
      </div>
      <ul className="flex gap-2 overflow-x-auto pb-1 lg:flex-col lg:gap-1 lg:overflow-visible lg:pb-0">
        {items.map((item) => {
          const isActive = active === item.id;
          return (
            <li key={item.id} className="shrink-0">
              <a
                href={`#${item.id}`}
                aria-current={isActive ? "location" : undefined}
                className={`block rounded-md border-l-2 px-3 py-1.5 text-sm leading-5 transition max-lg:whitespace-nowrap max-lg:rounded-full max-lg:border max-lg:border-l ${
                  isActive
                    ? "border-gold bg-white/5 text-white max-lg:border-gold"
                    : "border-transparent text-muted hover:text-white max-lg:border-line"
                }`}
              >
                {item.label}
              </a>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}