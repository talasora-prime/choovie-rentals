"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { TextField } from "@/components/ui/Field";
import { EmptyState } from "@/components/ui/Notice";
import { faqItems, filterFaq } from "@/lib/faq";
import { FaqEntry } from "./FaqEntry";

/** So few answers that we open them at once. */
const OPEN_ALL_UP_TO = 2;

/** Search and the questions. The server renders all of it, so it also reads, opens and searches (?q=) without JavaScript. */
export function FaqBrowser({ initialQuery = "" }: { initialQuery?: string }) {
  const [query, setQuery] = useState(initialQuery);
  const list = useRef<HTMLDivElement>(null);
  const groups = filterFaq(query);
  const count = groups.reduce((sum, group) => sum + group.items.length, 0);
  const searching = query.trim() !== "";

  // A link such as /faq#how-long-can-i-keep-my-rentals opens that answer.
  useEffect(() => {
    const openLinked = () => {
      const id = window.location.hash.slice(1);
      if (!faqItems.some((item) => item.id === id)) return;
      setQuery("");
      requestAnimationFrame(() => {
        const entry = document.getElementById(id);
        if (!(entry instanceof HTMLDetailsElement)) return;
        entry.open = true;
        entry.scrollIntoView();
      });
    };
    openLinked();
    window.addEventListener("hashchange", openLinked);
    return () => window.removeEventListener("hashchange", openLinked);
  }, []);

  // Closed answers print too.
  useEffect(() => {
    let opened: HTMLDetailsElement[] = [];
    const openAll = () => {
      opened = [...(list.current?.querySelectorAll<HTMLDetailsElement>("details:not([open])") ?? [])];
      for (const entry of opened) entry.open = true;
    };
    const closeAgain = () => {
      for (const entry of opened) entry.open = false;
    };
    window.addEventListener("beforeprint", openAll);
    window.addEventListener("afterprint", closeAgain);
    return () => {
      window.removeEventListener("beforeprint", openAll);
      window.removeEventListener("afterprint", closeAgain);
    };
  }, []);

  return (
    <div ref={list}>
      <form className="faq-search" action="/faq" role="search" aria-label="Questions" onSubmit={(event) => event.preventDefault()}>
        <TextField label="Search the questions" type="search" name="q" autoComplete="off" enterKeyHint="search" value={query} onChange={(event) => setQuery(event.target.value)} />
        <noscript><button className="ui-btn ui-btn-secondary ui-btn-md">Search</button></noscript>
      </form>
      <p className="faq-count" role="status">{searching ? `${count} ${count === 1 ? "answer" : "answers"} for "${query.trim()}"` : ""}</p>
      {count === 0 ? (
        <EmptyState title="No answer with those words" action={<Button onClick={() => { setQuery(""); list.current?.querySelector("input")?.focus(); }}>Show all questions</Button>}>
          Try fewer or other words, such as &quot;return&quot; or &quot;cancel&quot;. You can also ask us below.
        </EmptyState>
      ) : null}
      {groups.map((group) => (
        <section key={group.id} id={group.id} className="faq-group" aria-labelledby={`${group.id}-title`}>
          <h2 id={`${group.id}-title`} className="ui-h2">{group.label}</h2>
          {group.items.map((item) => <FaqEntry key={item.id} item={item} open={searching && count <= OPEN_ALL_UP_TO} />)}
        </section>
      ))}
    </div>
  );
}
