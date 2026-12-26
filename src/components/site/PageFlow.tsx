"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { MOVIES } from "./nav";
import { arrive, leave, travel } from "./travel";

/** Pages that are the same for everyone. Only these are fetched before the click: the queue and the account must never be a minute old. */
const READ_ONLY = /^\/(product|product-type|search|faq)(\/|\?|$)/;
const FULL = { kind: "full" } as const;

/** The link under an event, when it leads to another page of this site. */
function ownLink(event: Event): HTMLAnchorElement | null {
  const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>("a[href]") : null;
  if (!link || link.target || link.dataset.stay !== undefined || link.origin !== location.origin) return null;
  return link.pathname + link.search === location.pathname + location.search ? null : link;
}

const plain = (event: MouseEvent) => event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;

/** Where most visitors go from here: from the home page to the movies, from a list to its first title. */
function likelyNext(path: string): string | null {
  if (path === "/") return MOVIES;
  return /^\/(product-type|search)/.test(path) ? (document.querySelector("main .ui-card a, main .season a")?.getAttribute("href") ?? null) : null;
}

const warmed = new Set<string>();

/**
 * Makes moving between pages feel immediate: a public page is fetched when the pointer rests on its link or a finger touches it, and
 * once per visit the first list and the first title are fetched in a quiet moment, so their scripts and styles are here before the click.
 * A thin line at the top shows that a slower page is on its way.
 */
export function PageFlow() {
  const router = useRouter();
  const path = usePathname();
  const here = `${path}?${useSearchParams()}`;
  const [leaving, setLeaving] = useState("");

  const lastPath = useRef(path);
  useLayoutEffect(() => {
    if (lastPath.current === path) return;
    lastPath.current = path;
    if (!path.startsWith("/staff")) arrive();
  }, [path]);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const saveData = (navigator as { connection?: { saveData?: boolean } }).connection?.saveData;
    const onRest = (event: PointerEvent) => {
      clearTimeout(timer);
      const link = ownLink(event);
      const target = link ? link.pathname + link.search : "";
      if (saveData || !READ_ONLY.test(target)) return;
      timer = setTimeout(() => router.prefetch(target, FULL), event.pointerType === "mouse" ? 70 : 0);
    };
    const onClick = (event: MouseEvent) => {
      const link = plain(event) ? ownLink(event) : null;
      travel.back = false;
      leave(link);
      if (link) setLeaving(`${location.pathname}?${new URLSearchParams(location.search)}`);
    };
    const onHistory = () => { travel.back = true; leave(null); };
    // The browser kept the whole page while the visitor was on another site. The login, the queue and the stock may have changed since.
    const onReturn = (event: PageTransitionEvent) => { if (event.persisted) router.refresh(); };
    document.addEventListener("pointerover", onRest);
    document.addEventListener("click", onClick, { capture: true });
    addEventListener("popstate", onHistory);
    addEventListener("pageshow", onReturn);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("pointerover", onRest);
      document.removeEventListener("click", onClick, { capture: true });
      removeEventListener("popstate", onHistory);
      removeEventListener("pageshow", onReturn);
    };
  }, [router]);

  useEffect(() => {
    const kind = path.split("/")[1]!;
    if (warmed.has(kind) || (navigator as { connection?: { saveData?: boolean } }).connection?.saveData) return;
    const timer = setTimeout(() => {
      const next = likelyNext(path);
      if (!next) return;
      warmed.add(kind);
      router.prefetch(next, FULL);
    }, 1200);
    return () => clearTimeout(timer);
  }, [path, router]);

  return leaving === here ? <div className="site-progress" aria-hidden="true" /> : null;
}
