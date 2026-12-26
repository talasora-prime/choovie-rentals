"use client";

import { useEffect, useRef, type ReactNode } from "react";

/**
 * Plays "two orders fill a box" once, when it comes into view. The page arrives with the box full,
 * so without script, or with reduced motion, nothing is missing.
 */
export function BoxFill({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const box = ref.current;
    if (!box || matchMedia("(prefers-reduced-motion: reduce)").matches || box.getBoundingClientRect().top < innerHeight * 0.8) return;
    box.dataset.play = "wait";
    const seen = new IntersectionObserver(([entry]) => {
      if (!entry?.isIntersecting) return;
      box.dataset.play = "fill";
      seen.disconnect();
    }, { threshold: 0.35 });
    seen.observe(box);
    return () => seen.disconnect();
  }, []);
  return <div ref={ref} className="ui-wrap home-how">{children}</div>;
}
