"use client";

import { useEffect, useRef } from "react";

/** Moves keyboard and screen-reader focus to a saved-record message after navigation. */
export function SavedNotice({ id, children }: { id: string; children: string }) {
  const ref = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    node.focus();
    const frame = requestAnimationFrame(() => node.focus());
    return () => cancelAnimationFrame(frame);
  }, [children]);
  return (
    <p ref={ref} id={id} role="status" tabIndex={-1} className="text-sm leading-[23px] text-white outline-none">
      {children}
    </p>
  );
}
