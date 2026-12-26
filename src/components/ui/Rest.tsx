"use client";

import { useDeferredValue, useSyncExternalStore, type ReactNode } from "react";
import { travel } from "@/components/site/travel";

const never = () => () => {};

/**
 * The part of a long list below the first screen. After a click it is drawn a moment later, so the page itself stands sooner.
 * On the first load it is in the HTML, and after Back it is there at once: the browser needs the full height to find the old place.
 */
export function Rest({ children }: { children: ReactNode }) {
  const inHtml = useSyncExternalStore(never, () => false, () => true);
  const all = useDeferredValue(true, inHtml || !travel.clicked);
  return all ? children : <span className="ui-rest" aria-hidden="true" />;
}
