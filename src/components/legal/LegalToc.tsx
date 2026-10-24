"use client";

import { useEffect, useId, useRef, useState } from "react";
import { ChevronDown, List } from "lucide-react";

export type TocItem = { id: string; label: string };

// A section is "current" once its top edge passes this line (px from the top of
// the window). Keep it a bit larger than the sections' scroll-mt-24 (96px) so a
// section you just jumped to always counts as current.
const OFFSET = 120;
const DESKTOP_QUERY = "(min-width: 1280px)";

export function LegalToc({ items }: { items: TocItem[] }) {
  const [active, setActive] = useState(items[0]?.id);
  const [open, setOpen] = useState(true);
  const listRef = useRef<HTMLUListElement>(null);
  const panelId = useId();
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
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    list.scrollTo({
      left: link.offsetLeft - (list.clientWidth - link.offsetWidth) / 2,
      behavior: reduce ? "auto" : "smooth",
    });
  }, [active]);

  useEffect(() => {
    const mq = window.matchMedia(DESKTOP_QUERY);
    const sync = () => {
      if (mq.matches) setOpen(true);
    };
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  return (
    <nav
      aria-label="Table of contents"
      className="min-w-0 rounded-xl border border-[#222d56] bg-[rgba(11,15,36,0.9)] p-4 shadow-[0px_20px_25px_-5px_rgba(0,0,0,0.1),0px_8px_10px_-6px_rgba(0,0,0,0.1)] backdrop-blur-[2px] xl:p-5"
    >
      <div className="flex items-center justify-between gap-3 border-b border-[#161f3f] pb-3 max-xl:border-b-0 max-xl:pb-0">
        <p className="flex items-center gap-2 font-[family-name:var(--font-sora)] text-xs font-bold uppercase leading-4 tracking-[0.6px] text-[#d99b43]">
          <List size={14} aria-hidden="true" /> Table of contents
        </p>
        <button
          type="button"
          className="inline-flex size-11 shrink-0 items-center justify-center rounded-md text-[#94a3b8] transition-[color,background-color,transform] duration-200 ease-out hover:bg-white/[0.04] hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#ce9143] motion-reduce:transition-none xl:hidden"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => setOpen((value) => !value)}
        >
          <ChevronDown
            size={16}
            aria-hidden="true"
            className={`transition-transform duration-200 ease-out motion-reduce:transition-none ${open ? "rotate-180" : ""}`}
          />
          <span className="sr-only">{open ? "Hide sections" : "Show sections"}</span>
        </button>
      </div>
      <div
        id={panelId}
        hidden={!open}
        inert={!open}
        className={open ? undefined : "max-xl:hidden"}
      >
        <ul
          ref={listRef}
          className={`relative flex min-h-0 min-w-0 gap-2 overflow-x-auto [scrollbar-width:none] transition-[opacity,transform] duration-200 ease-out motion-reduce:transition-none [&::-webkit-scrollbar]:hidden max-xl:pt-3 xl:flex-col xl:gap-1 xl:overflow-visible xl:pt-4 ${
            open ? "opacity-100" : "max-xl:-translate-y-1 max-xl:opacity-0"
          }`}
        >
          {items.map((item) => {
            const isActive = active === item.id;
            return (
              <li key={item.id} className="shrink-0 xl:shrink">
                <a
                  href={`#${item.id}`}
                  aria-current={isActive ? "location" : undefined}
                  onClick={() => {
                    lock.current = { settledY: null };
                    setActive(item.id);
                    armSettle();
                  }}
                  className={`block rounded-md border-l-2 px-3 py-2 font-[family-name:var(--font-libre)] text-sm leading-5 transition-[color,background-color,border-color,transform] duration-200 ease-out hover:translate-x-0.5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#ce9143] motion-reduce:transform-none motion-reduce:transition-none max-xl:min-h-11 max-xl:translate-x-0 max-xl:whitespace-nowrap max-xl:rounded-full max-xl:border max-xl:border-l max-xl:py-2 max-xl:hover:translate-x-0 ${
                    isActive
                      ? "border-[#d99b43] bg-white/5 text-white max-xl:border-[#d99b43]"
                      : "border-transparent text-[#94a3b8] hover:border-[#d99b43]/70 hover:bg-white/[0.04] hover:text-white max-xl:border-[#222d56]"
                  }`}
                >
                  {item.label}
                </a>
              </li>
            );
          })}
        </ul>
      </div>
    </nav>
  );
}
