"use client";

import { useEffect, useRef, useState } from "react";
import { catchFocus } from "./focus";

/**
 * For a page the server draws again after a click, such as a price with a discount code. When `watch` changes, a screen reader
 * says `text`, and a focus that got lost goes to the first of `focus`. Says nothing when the page opens.
 */
export function ChangeNews({ watch, text, focus = [] }: { watch: string; text: string; focus?: string[] }) {
  const [news, setNews] = useState("");
  const last = useRef(watch);
  const now = useRef({ text, focus });
  now.current = { text, focus };
  useEffect(() => {
    if (last.current === watch) return;
    last.current = watch;
    setNews(now.current.text);
    catchFocus(...now.current.focus);
  }, [watch]);
  return <p className="sr-only" role="status">{news}</p>;
}
