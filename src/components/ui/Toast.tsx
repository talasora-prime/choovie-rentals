"use client";

import { usePathname } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { catchFocus } from "./focus";
import { X } from "./marks";

type Action = { label: string; run: () => void };
export type ToastMessage = {
  text: ReactNode;
  tone?: "plain" | "bad";
  action?: Action;
  /** Other answers to the same question, such as "Change to: Blu-ray, DVD". */
  choices?: { label: string; items: Action[] };
};
type Item = ToastMessage & { id: number; path: string | null; from: Element | null };

const ToastContext = createContext<(message: ToastMessage | null) => void>(() => {});

/** `const toast = useToast(); toast({ text: "Made is in your queue", action: { label: "Undo", run } })`. `toast(null)` takes the message away. */
export const useToast = () => useContext(ToastContext);

const TYPING = "input, textarea, select, [contenteditable]";

/**
 * One message at a time, bottom of the screen, 6 seconds, stays while the pointer or focus is on it.
 * A message with an action stays until it is used, closed, replaced or the page changes: not everybody finds a button
 * at the end of the page in 6 seconds. Ctrl+Z (or Command+Z) presses it from anywhere.
 */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [item, setItem] = useState<Item | null>(null);
  const [held, setHeld] = useState(false);
  const next = useRef(1);
  const box = useRef<HTMLDivElement>(null);
  const path = usePathname();
  const here = useRef(path);
  useEffect(() => {
    here.current = path;
  }, [path]);

  const show = useCallback((message: ToastMessage | null) => {
    setHeld(false);
    setItem(message && { ...message, id: next.current++, path: here.current, from: document.activeElement });
  }, []);

  /** The focus goes back to where it was, when it is on the message. */
  const leave = useCallback((from: Element | null) => {
    if (box.current?.contains(document.activeElement)) {
      if (from instanceof HTMLElement && from.isConnected) from.focus();
    }
    setItem(null);
  }, []);
  const act = useCallback((one: Item, answer = one.action) => {
    leave(one.from);
    answer?.run();
    // What the action brings back takes the focus itself. This is for the case that nothing did.
    setTimeout(catchFocus, 1000);
  }, [leave]);

  const stays = Boolean(item?.action) && item?.path === path;
  useEffect(() => {
    if (!item || held || stays) return;
    const timer = setTimeout(() => setItem(null), 6000);
    return () => clearTimeout(timer);
  }, [item, held, stays]);

  useEffect(() => {
    if (!item) return;
    // The message may have come up over the very button that has the focus.
    const focused = document.activeElement;
    if (focused?.matches(":focus-visible") && !box.current?.contains(focused)) focused.scrollIntoView?.({ block: "nearest" });
    if (!item.action) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== "z" || !(event.ctrlKey || event.metaKey) || event.shiftKey || event.altKey) return;
      if (event.target instanceof Element && event.target.closest(TYPING)) return;
      event.preventDefault();
      act(item);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [item, act]);

  return (
    <ToastContext.Provider value={show}>
      {children}
      <div ref={box} className="ui-toasts" role="status" aria-live="polite">
        {item ? (
          <div key={item.id} className={`ui-toast ui-toast-${item.tone ?? "plain"}`} onPointerEnter={() => setHeld(true)} onPointerLeave={() => setHeld(false)} onFocus={() => setHeld(true)} onBlur={() => setHeld(false)}>
            <span>{item.text}</span>
            {item.choices?.items.length ? <div className="ui-toast-choices"><small aria-hidden="true">{item.choices.label}</small>{item.choices.items.map((choice) => <button key={choice.label} type="button" aria-label={`${item.choices!.label} ${choice.label}`} onClick={() => act(item, choice)}>{choice.label}</button>)}</div> : null}
            {item.action ? (
              <>
                <button type="button" aria-keyshortcuts="Control+Z Meta+Z" onClick={() => act(item)}>{item.action.label}</button>
                <button type="button" className="ui-toast-close" aria-label="Hide message" onClick={() => { leave(item.from); catchFocus(); }}><X aria-hidden="true" size={20} /></button>
              </>
            ) : null}
          </div>
        ) : null}
      </div>
    </ToastContext.Provider>
  );
}
