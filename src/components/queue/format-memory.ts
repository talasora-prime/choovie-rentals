"use client";
// The format the member chose last: in a list of formats, in the message after adding, in the queue or on a title page.
import { useSyncExternalStore } from "react";
import { FORMAT_SLUG } from "@/lib/catalog/format-slug";
import type { DiscFormat } from "@/lib/catalog/types";
import { FORMAT_COOKIE, formatFromCookie } from "@/lib/queue/format-cookie";

const YEAR = 365 * 86_400;
const listeners = new Set<() => void>();
/** For a browser that refuses cookies: the choice then holds until the page is loaded again. */
let chosen: DiscFormat | null = null;

export function likedFormat(): DiscFormat | null {
  return formatFromCookie(new RegExp(`(?:^|; )${FORMAT_COOKIE}=([\\w-]+)`).exec(document.cookie)?.[1]) ?? chosen;
}

/** Null forgets it, for undo. */
export function likeFormat(format: DiscFormat | null): void {
  chosen = format;
  document.cookie = `${FORMAT_COOKIE}=${format ? FORMAT_SLUG[format] : ""}; path=/; max-age=${format ? YEAR : 0}; samesite=lax${window.location.protocol === "https:" ? "; secure" : ""}`;
  listeners.forEach((tell) => tell());
}

/** Null on the server and for the first moment in the browser, so the page and its HTML agree. */
export function useLikedFormat(): DiscFormat | null {
  return useSyncExternalStore((tell) => (listeners.add(tell), () => void listeners.delete(tell)), likedFormat, () => null);
}

const TOLD = "choovie-4k-told";

/** A sentence for the first 4K disc somebody adds in this browser, then never again. */
export function playerNote(format: DiscFormat): string {
  if (format !== "4K UHD") return "";
  try {
    if (localStorage.getItem(TOLD)) return "";
    localStorage.setItem(TOLD, "1");
  } catch {
    // Storage is blocked: say it each time.
  }
  return ". 4K UHD needs a 4K player";
}
