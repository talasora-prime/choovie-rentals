"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";

const READ_ONLY = /^\/(product|product-type|search)(\/|\?|$)/;

/** The link under an event, when it leads to another page of this site. */
function ownLink(event: Event): URL | null {
  const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>("a[href]") : null;
  if (!link || link.target || link.dataset.stay !== undefined || link.origin !== location.origin) return null;
  return link.pathname + link.search === location.pathname + location.search ? null : new URL(link.href);
}

/**
 * Makes moving between pages feel immediate: a public page is fetched when the pointer rests on its link,
 * and a thin line at the top shows that a slower one is on its way.
 */
export function PageFlow() {
  const router = useRouter();
  const here = `${usePathname()}?${useSearchParams()}`;
  const [leaving, setLeaving] = useState("");
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const saveData = (navigator as { connection?: { saveData?: boolean } }).connection?.saveData;
    const onRest = (event: PointerEvent) => {
      clearTimeout(timer);
      const url = ownLink(event);
      const path = url ? url.pathname + url.search : "";
      if (saveData || !READ_ONLY.test(path)) return;
      timer = setTimeout(() => router.prefetch(path, { kind: "full" }), event.pointerType === "mouse" ? 70 : 0);
    };
    const onClick = (event: MouseEvent) => {
      if (event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey && ownLink(event)) setLeaving(`${location.pathname}?${new URLSearchParams(location.search)}`);
    };
    document.addEventListener("pointerover", onRest);
    document.addEventListener("click", onClick);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("pointerover", onRest);
      document.removeEventListener("click", onClick);
    };
  }, [router]);
  return leaving === here ? <div className="site-progress" aria-hidden="true" /> : null;
}
