"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";

type Action = { label: string; run: () => void };
export type ToastMessage = {
  text: ReactNode;
  tone?: "plain" | "bad";
  action?: Action;
  /** Other answers to the same question, such as "Change to: Blu-ray, DVD". */
  choices?: { label: string; items: Action[] };
};
type Item = ToastMessage & { id: number };

const ToastContext = createContext<(message: ToastMessage | null) => void>(() => {});

/** `const toast = useToast(); toast({ text: "Made is in your queue", action: { label: "Undo", run } })`. `toast(null)` takes the message away. */
export const useToast = () => useContext(ToastContext);

/** One message at a time, bottom of the screen, 6 seconds or 10 with choices, stays while the pointer or focus is on it. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [item, setItem] = useState<Item | null>(null);
  const [held, setHeld] = useState(false);
  const next = useRef(1);
  const show = useCallback((message: ToastMessage | null) => {
    setHeld(false);
    setItem(message && { ...message, id: next.current++ });
  }, []);
  useEffect(() => {
    if (!item || held) return;
    const timer = setTimeout(() => setItem(null), item.choices?.items.length ? 10_000 : 6000);
    return () => clearTimeout(timer);
  }, [item, held]);
  // The answer may bring its own message, so this one goes first.
  const button = ({ label, run }: Action, name?: string) => <button key={label} type="button" aria-label={name} onClick={() => { setItem(null); run(); }}>{label}</button>;
  return (
    <ToastContext.Provider value={show}>
      {children}
      <div className="ui-toasts" role="status" aria-live="polite">
        {item ? (
          <div key={item.id} className={`ui-toast ui-toast-${item.tone ?? "plain"}`} onPointerEnter={() => setHeld(true)} onPointerLeave={() => setHeld(false)} onFocus={() => setHeld(true)} onBlur={() => setHeld(false)}>
            <span>{item.text}</span>
            {item.choices?.items.length ? <div className="ui-toast-choices"><small aria-hidden="true">{item.choices.label}</small>{item.choices.items.map((choice) => button(choice, `${item.choices!.label} ${choice.label}`))}</div> : null}
            {item.action ? button(item.action) : null}
          </div>
        ) : null}
      </div>
    </ToastContext.Provider>
  );
}
