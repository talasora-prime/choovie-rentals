"use client";

import { useEffect, useRef, useState } from "react";
import { List } from "lucide-react";

export type TocItem = {
  id: string;
  label: string;
  /** Shorter chip shown on small screens. The full label stays on desktop. */
  shortLabel?: string;
  /** Drop this entry from the horizontal chip row. It stays in the desktop list. */
  mobileHidden?: boolean;
};

// A section is "current" once its top edge passes this line (px from the top of
// the window). Keep it a bit larger than the sections' scroll-mt-24 (96px) so a
// section you just jumped to always counts as current.
const OFFSET = 120;

export function LegalToc({ items }: { items: TocItem[] }) {
  const [active, setActive] = useState(items[0]?.id);
  const listRef = useRef<HTMLUListElement>(null);
  // Set when a link is clicked. Keeps the clicked item highlighted, even when the
  // page is too short to scroll that section all the way to the top.
  const lock = useRef<{ settledY: number | null } | null>(null);
  const settleTimer = useRef<number | undefined>(undefined);

  const armSettle = () => {
    window.clearTimeout(settleTimer.current);
    settleTimer.current = window.setTimeout(() => {
      if (lock.current) lock.current.settledY = window.scrollY;
    }, 150);
  };

  useEffect(() => {
    const ids = items.map((i) => i.id);
    let frame = 0;

    const update = () => {
      frame = 0;

      if (lock.current) {
        if (lock.current.settledY === null) {
          armSettle(); // still animating to the clicked section
          return;
        }
        if (Math.abs(window.scrollY - lock.current.settledY) < 4) return;
        lock.current = null; // the reader scrolled away: back to automatic
      }

      const atBottom =
        window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4;
      if (atBottom) {
        setActive(ids[ids.length - 1]);
        return;
      }

      let current = ids[0];
      for (const id of ids) {
        const el = document.getElementById(id);
        if (el && el.getBoundingClientRect().top <= OFFSET) current = id;
      }
      setActive(current);
    };

    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };

    update();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    return () => {
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      cancelAnimationFrame(frame);
      window.clearTimeout(settleTimer.current);
    };
  }, [items]);

  // On mobile, slide the pill row so the active pill stays in view.
  useEffect(() => {
    const list = listRef.current;
    const link = list?.querySelector<HTMLElement>("[aria-current]");
    if (!list || !link || list.scrollWidth <= list.clientWidth) return;
    list.scrollTo({
      left: link.offsetLeft - (list.clientWidth - link.offsetWidth) / 2,
      behavior: "smooth",
    });
  }, [active]);

  return (
    <nav aria-label="Table of contents">
      <div className="mb-3 flex items-center justify-between gap-3">
        <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-gold">
          <List size={14} className="shrink-0" aria-hidden="true" /> Table of contents
        </p>
        <span className="shrink-0 whitespace-nowrap text-[11px] text-muted lg:hidden">Scroll horizontally →</span>
      </div>
      <ul
        ref={listRef}
        className="relative flex min-w-0 gap-2.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden lg:flex-col lg:gap-1 lg:overflow-visible"
      >
        {items.map((item) => {
          const isActive = active === item.id;
          return (
            <li key={item.id} className={item.mobileHidden ? "shrink-0 max-lg:hidden" : "shrink-0"}>
              <a
                href={`#${item.id}`}
                aria-current={isActive ? "location" : undefined}
                onClick={() => {
                  lock.current = { settledY: null };
                  setActive(item.id);
                  armSettle();
                }}
                className={`block rounded-md border-l-2 px-3 py-1.5 text-sm leading-5 transition max-lg:whitespace-nowrap max-lg:rounded-lg max-lg:border max-lg:border-l max-lg:px-[13px] max-lg:py-[7px] max-lg:text-xs max-lg:leading-4 ${
                  isActive
                    ? "border-gold bg-white/5 text-white max-lg:border-gold"
                    : "border-transparent text-muted hover:text-white max-lg:border-line"
                }`}
              >
                {item.shortLabel ? (
                  <>
                    <span className="lg:hidden">{item.shortLabel}</span>
                    <span className="max-lg:hidden">{item.label}</span>
                  </>
                ) : (
                  item.label
                )}
              </a>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
