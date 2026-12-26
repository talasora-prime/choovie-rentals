"use client";

import { useEffect } from "react";

/** Puts the cursor in the page's search field, ready for the scanner. Not on touch screens: the keyboard would cover the list. */
export function FocusSearch() {
  useEffect(() => {
    if (!window.matchMedia("(hover: hover) and (pointer: fine)").matches) return;
    if (document.activeElement && document.activeElement !== document.body) return;
    document.querySelector<HTMLInputElement>('.st-main input[type="search"]')?.focus({ preventScroll: true });
  }, []);
  return null;
}
