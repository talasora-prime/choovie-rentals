"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";

export type ToastMessage = { text: ReactNode; tone?: "plain" | "bad"; action?: { label: string; run: () => void } };
type Item = ToastMessage & { id: number };

const ToastContext = createContext<(message: ToastMessage | null) => void>(() => {});

/** `const toast = useToast(); toast({ text: "Made is in your queue", action: { label: "Undo", run } })`. `toast(null)` takes the message away. */
export const useToast = () => useContext(ToastContext);

/** One message at a time, bottom of the screen, 6 seconds, stays while the pointer or focus is on it. */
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
    const timer = setTimeout(() => setItem(null), 6000);
    return () => clearTimeout(timer);
  }, [item, held]);
  return (
    <ToastContext.Provider value={show}>
      {children}
      <div className="ui-toasts" role="status" aria-live="polite">
        {item ? (
          <div key={item.id} className={`ui-toast ui-toast-${item.tone ?? "plain"}`} onPointerEnter={() => setHeld(true)} onPointerLeave={() => setHeld(false)} onFocus={() => setHeld(true)} onBlur={() => setHeld(false)}>
            <span>{item.text}</span>
            {item.action ? (
              <button type="button" onClick={() => { item.action!.run(); setItem(null); }}>
                {item.action.label}
              </button>
            ) : null}
          </div>
        ) : null}
      </div>
    </ToastContext.Provider>
  );
}
