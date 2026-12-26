"use client";

import { useEffect, useRef, useState } from "react";

/** For people with a mouse and no sideways wheel. Keyboard and touch already move the shelf, so these stay out of their way. */
export function ShelfArrows() {
  const ref = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState({ back: false, on: false });
  const row = () => ref.current?.parentElement?.querySelector("ul");
  useEffect(() => {
    const list = row();
    if (!list) return;
    const read = () => {
      const next = { back: list.scrollLeft > 8, on: list.scrollLeft + list.clientWidth < list.scrollWidth - 8 };
      setMore((now) => (now.back === next.back && now.on === next.on ? now : next));
    };
    read();
    const size = new ResizeObserver(read);
    size.observe(list);
    list.addEventListener("scroll", read, { passive: true });
    return () => {
      size.disconnect();
      list.removeEventListener("scroll", read);
    };
  }, []);
  const go = (side: 1 | -1) => row()?.scrollBy({ left: side * innerWidth * 0.72, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  return (
    <div ref={ref} className="ui-arrows" aria-hidden="true">
      {([-1, 1] as const).map((side) => (
        <button key={side} type="button" tabIndex={-1} hidden={side === 1 ? !more.on : !more.back} onClick={() => go(side)}>
          <svg width="22" height="22" viewBox="0 0 22 22" fill="none" stroke="currentColor" strokeWidth="2.4"><path d={side === 1 ? "m8 4 7 7-7 7" : "m14 4-7 7 7 7"} /></svg>
        </button>
      ))}
    </div>
  );
}
