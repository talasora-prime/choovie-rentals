"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { FormatMark } from "@/components/ui/FormatMark";
import { SearchIcon } from "@/components/site/icons";
import { fullName, plural, splitDiscLabel } from "@/components/site/format";
import { COMING_SOON, MOVIES, SEARCH, searchHref, SHOWS } from "@/components/site/nav";
import type { SearchHit } from "@/lib/catalog/types";
import { posterUrl } from "@/lib/media";
import "./search.css";

type Answer = { q: string; items: SearchHit[]; total: number } | { q: string; failed: true };
const SHOWN = 7;
const PLACES = [{ href: MOVIES, label: "Movies" }, { href: SHOWS, label: "Shows" }, { href: COMING_SOON, label: "Coming soon" }];
/** A season with several discs is one suggestion, not its first disc. */
const hitName = (title: SearchHit) => (title.seasonDiscs > 1 ? `${title.name}, ${splitDiscLabel(title.discLabel).season}` : fullName(title));
const DECADES = [2020, 2010, 2000, 1990, 1980, 1970];

/** Results while you type. Arrows choose, Enter opens, Escape closes. */
export default function SearchOverlay({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const [text, setText] = useState("");
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [active, setActive] = useState(-1);
  const q = text.trim();

  useEffect(() => dialog.current?.showModal(), []);

  useEffect(() => {
    setActive(-1);
    if (!q) return setAnswer(null);
    const stop = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const response = await fetch(`/api/search?s=${encodeURIComponent(q)}`, { signal: stop.signal });
        if (!response.ok) throw new Error(String(response.status));
        setAnswer({ q, ...((await response.json()) as { items: SearchHit[]; total: number }) });
      } catch {
        if (!stop.signal.aborted) setAnswer({ q, failed: true });
      }
    }, 90);
    return () => {
      clearTimeout(timer);
      stop.abort();
    };
  }, [q]);

  const failed = answer !== null && "failed" in answer;
  const items = answer && !failed ? answer.items.slice(0, SHOWN) : [];
  const total = answer && !failed ? answer.total : 0;
  // One more row than there are titles: "see all results".
  const rows = items.length ? items.length + 1 : 0;
  const go = (href: string) => {
    onClose();
    router.push(href);
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      if (!rows) return;
      event.preventDefault();
      setActive((now) => (event.key === "ArrowDown" ? (now + 1) % rows : (now <= 0 ? rows : now) - 1));
    } else if (event.key === "Enter" && !event.nativeEvent.isComposing) {
      event.preventDefault();
      const chosen = items[active];
      go(chosen ? `/product/${chosen.slug}` : searchHref(q));
    }
  };

  return (
    <dialog ref={dialog} className="search" aria-label="Search" onClose={onClose} onClick={(event) => event.target === dialog.current && onClose()}>
      <form action={SEARCH} role="search" className="search-bar" onSubmit={(event) => { event.preventDefault(); go(searchHref(q)); }}>
        <SearchIcon />
        <input
          name="s"
          type="text"
          inputMode="search"
          enterKeyHint="search"
          autoFocus
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          maxLength={100}
          placeholder="Search movies and shows"
          aria-label="Search movies and shows"
          role="combobox"
          aria-expanded={rows > 0}
          aria-controls="search-results"
          aria-autocomplete="list"
          aria-activedescendant={active >= 0 ? `search-${active}` : undefined}
          value={text}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={onKeyDown}
        />
        <button type="button" className="search-close" onClick={onClose}>Close</button>
      </form>
      <p className="sr-only" role="status">{answer && answer.q === q ? (failed ? "Search did not answer." : `${total} ${total === 1 ? "result" : "results"}`) : ""}</p>
      <div className="search-out" data-old={answer !== null && answer.q !== q}>
        {rows ? (
          <div role="listbox" id="search-results" aria-label="Results">
            {items.map((title, index) => (
              <a key={title.slug} id={`search-${index}`} role="option" tabIndex={-1} aria-selected={index === active} href={`/product/${title.slug}`} className="search-row" onPointerMove={() => setActive(index)} onClick={(event) => { if (event.metaKey || event.ctrlKey) return; event.preventDefault(); go(`/product/${title.slug}`); }}>
                <span className="search-poster" style={{ backgroundColor: title.posterColor }}><img src={posterUrl(title.posterKey, 160)} alt="" width={48} height={72} /></span>
                <span className="search-name">{hitName(title)}<small>{[title.year, title.kind === "show" ? "Show" : "Movie", title.seasonDiscs > 1 ? plural(title.seasonDiscs, "disc") : "", title.comingSoon ? "Coming soon" : ""].filter(Boolean).join(", ")}</small></span>
                <span className="search-marks">{title.discs.map((disc) => <FormatMark key={disc.format} format={disc.format} />)}</span>
              </a>
            ))}
            <a id={`search-${items.length}`} role="option" tabIndex={-1} aria-selected={active === items.length} href={searchHref(q)} className="search-all" onPointerMove={() => setActive(items.length)} onClick={(event) => { if (event.metaKey || event.ctrlKey) return; event.preventDefault(); go(searchHref(q)); }}>
              See all results for “{q}”<span>{total}</span>
            </a>
          </div>
        ) : answer ? (
          <p className="search-none">{failed ? "Search didn't answer. Check your connection, or press Enter to try the full search." : <>No titles match “{answer.q}”. Check the spelling, or try fewer letters.</>}</p>
        ) : q ? null : (
          <nav className="search-start" aria-label="Browse">
            <ul>{PLACES.map(({ href, label }) => <li key={href}><Link href={href} prefetch={false} onClick={onClose}>{label}</Link></li>)}</ul>
            <p>Movies by decade</p>
            <ul className="search-decades">{DECADES.map((year) => <li key={year}><Link href={`${MOVIES}?decade=${year}`} prefetch={false} onClick={onClose}>{year}s</Link></li>)}</ul>
          </nav>
        )}
      </div>
    </dialog>
  );
}
