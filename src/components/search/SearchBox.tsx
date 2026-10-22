"use client";

import { useEffect, useId, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Search } from "lucide-react";
import { useLiveSearch } from "./useLiveSearch";
import { resultsHref } from "../nav";

const row = "flex min-h-[76px] font-display items-center gap-3 rounded-[4px] border border-transparent px-3 py-2 text-sm outline-none!";

export function SearchBox({ className = "" }: { className?: string }) {
  const router = useRouter();
  const uid = useId();
  const listId = `${uid}-list`;
  const wrapRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [value, setValue] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1); // -1 is the input; 0..n-1 suggestions; n is "Show more"
  const { status, items, total, retry } = useLiveSearch(value);

  const hasMore = total > items.length;
  const rows = items.length + (hasMore ? 1 : 0);
  const showPanel = open && status !== "idle";
  const optionId = (i: number) => `${uid}-opt-${i}`;

  useEffect(() => setActive(-1), [items]);

  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, []);

  const close = () => {
    setOpen(false);
    setActive(-1);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setOpen(true);
      setActive((i) => Math.min(i + 1, rows - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => Math.max(i - 1, -1));
    } else if (e.key === "Escape") {
      if (open) {
        e.preventDefault();
        close();
      } else if (value) setValue("");
    }
  };

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!value.trim()) return;
    const target = active >= 0 && active < items.length ? items[active].url : resultsHref(value);
    close();
    router.push(target);
  };

  const message =
    status === "loading" ? "Searching" :
    status === "success" ? `${total} ${total === 1 ? "result" : "results"}. Use the up and down arrows to choose.` :
    status === "empty" ? "No titles found" :
    status === "error" ? "Search is unavailable" : "";

  return (
    <div
      ref={wrapRef}
      className={`relative ${className}`}
      onBlur={(e) => {
        if (!wrapRef.current?.contains(e.relatedTarget as Node | null)) close();
      }}
    >
      <form role="search" onSubmit={onSubmit} className="flex h-11 items-center gap-2 rounded-[4px] border border-white/13 bg-night px-3 focus-within:border-gold focus-within:ring-1 focus-within:ring-gold">
        <input
          ref={inputRef}
          type="text"
          role="combobox"
          aria-label="Search titles"
          aria-expanded={showPanel}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={showPanel && active >= 0 ? optionId(active) : undefined}
          autoComplete="off"
          placeholder="Search"
          value={value}
          onChange={(e) => {
            setValue(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={onKeyDown}
          className="min-w-0 flex-1 bg-transparent font-display text-sm text-white outline-none! placeholder:text-white/66"
        />
        {value && (
          <button
            type="button"
            onClick={() => {
              setValue("");
              inputRef.current?.focus();
            }}
            className="h-10 px-1 text-xs text-white/76 hover:text-white"
          >
            Clear
          </button>
        )}
        <button type="submit" aria-label="Search" className="grid h-10 w-7 place-items-center text-white hover:text-gold">
          <Search size={18} aria-hidden="true" />
        </button>
      </form>

      <p role="status" className="sr-only">{message}</p>

      {showPanel && (
        <div className="absolute inset-x-0 top-full z-30 mt-1 flex flex-col gap-3 rounded-[4px] border border-white/13 bg-navy p-3 shadow-2xl">
          {status === "loading" && <p className="text-sm font-medium text-white/76">Searching…</p>}

          {status === "empty" && (
            <div className="px-1 py-1">
              <p className="font-display text-base font-semibold">No titles found</p>
              <p className="mt-3 text-xs text-white/76">Try another title or check your spelling.</p>
              <button
                type="button"
                onClick={() => {
                  setValue("");
                  inputRef.current?.focus();
                }}
                className="mt-1 flex h-11 items-center text-sm font-medium text-gold"
              >
                Clear search
              </button>
            </div>
          )}

          {status === "error" && (
            <div className="px-1 py-1">
              <p className="font-display text-base font-semibold text-[#f08f95]">Search is unavailable</p>
              <p className="mt-2 text-xs text-white/76">We couldn’t load suggestions. Try again.</p>
              <button
                type="button"
                onClick={() => {
                  retry();
                  inputRef.current?.focus();
                }}
                className="mt-1 flex h-11 items-center text-sm font-medium text-gold"
              >
                Try again
              </button>
            </div>
          )}

          {status === "success" && (
            <>
              <ul id={listId} role="listbox" aria-label="Suggestions" onMouseDown={(e) => e.preventDefault()}>
                {items.map((item, i) => (
                  <li key={item.slug} role="presentation">
                    <Link
                      id={optionId(i)}
                      role="option"
                      aria-selected={active === i}
                      href={item.url}
                      tabIndex={-1}
                      onClick={close}
                      onMouseEnter={() => setActive(i)}
                      className={`${row} ${active === i ? "border-gold bg-navy text-gold" : "text-white hover:border-gold active:border-gold"}`}
                    >
                      <span
                        aria-hidden="true"
                        className="size-11 shrink-0 rounded-[4px]"
                        style={{ background: `linear-gradient(135deg, ${item.poster[0]}, ${item.poster[1]})` }}
                      />
                      <span className="min-w-0 flex-1">{item.name}</span>
                    </Link>
                  </li>
                ))}
                {hasMore && (
                  <li role="presentation" className="mt-3">
                    <Link
                      id={optionId(items.length)}
                      role="option"
                      aria-selected={active === items.length}
                      href={resultsHref(value)}
                      tabIndex={-1}
                      onClick={close}
                      onMouseEnter={() => setActive(items.length)}
                      className={`flex h-11 items-center rounded-[4px] border-2 border-gold px-3 text-sm font-medium text-gold outline-none! ${active === items.length ? "bg-gold/15" : ""}`}
                    >
                      Show more
                    </Link>
                  </li>
                )}
              </ul>
              <p className="hidden px-1 text-xs text-white/66 sm:block">↑ ↓ to choose · Enter to open · Esc to close</p>
            </>
          )}
        </div>
      )}
    </div>
  );
}
