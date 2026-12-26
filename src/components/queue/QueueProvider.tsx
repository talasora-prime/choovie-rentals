"use client";

import { usePathname } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useToast } from "@/components/ui/Toast";

export type QueueAnswer = { ok: true; ids: string[]; /** For several discs: the ones that are new. */ added?: boolean | string[] } | { ok: false; code: string; error: string };
type Snapshot = { ready: boolean; signedIn: boolean; ids: string[] };
type QueueContextValue = Snapshot & {
  count: number;
  has: (discId: string) => boolean;
  add: (discId: string, place?: number) => Promise<QueueAnswer>;
  remove: (discId: string) => Promise<QueueAnswer>;
  move: (discId: string, place: number) => Promise<QueueAnswer>;
  /** Another format of the same title takes this disc's place. */
  swap: (discId: string, to: string) => Promise<QueueAnswer>;
  addAll: (discIds: string[]) => Promise<QueueAnswer>;
  removeAll: (discIds: string[]) => Promise<QueueAnswer>;
  refresh: () => Promise<void>;
};

const failed = { ok: false as const, code: "failed", error: "We couldn't save that. Check your connection and try again." };
const start: Snapshot = { ready: false, signedIn: false, ids: [] };
const QueueContext = createContext<QueueContextValue>({
  ...start, count: 0, has: () => false, add: async () => failed, remove: async () => failed, move: async () => failed, swap: async () => failed, addAll: async () => failed, removeAll: async () => failed, refresh: async () => {},
});

/** Which discs are in the member's queue, and the changes to it. Works on every page. */
export const useQueue = () => useContext(QueueContext);

const PENDING = "choovie-add-after-login";

type Pending = { discIds: string[]; /** What to say when they are in the queue. */ text: string };

/** Remember the discs a visitor tapped, so they are in the queue after login. */
export function addAfterLogin(pending: Pending): void {
  try {
    sessionStorage.setItem(PENDING, JSON.stringify(pending));
  } catch {
    // Storage is blocked: the visitor taps once more after login.
  }
}

function takePending(): Pending | null {
  try {
    const saved = JSON.parse(sessionStorage.getItem(PENDING) ?? "null") as { discIds?: unknown; text?: unknown } | null;
    if (!Array.isArray(saved?.discIds) || typeof saved.text !== "string") return null;
    sessionStorage.removeItem(PENDING);
    return { discIds: saved.discIds, text: saved.text };
  } catch {
    return null;
  }
}

async function call(method: "POST" | "PATCH" | "DELETE", body: object): Promise<QueueAnswer> {
  try {
    const response = await fetch("/api/queue", { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const result = (await response.json()) as { ids?: string[]; added?: boolean | string[]; code?: string; error?: string };
    if (response.ok && result.ids) return { ok: true, ids: result.ids, added: result.added };
    return { ok: false, code: result.code ?? "failed", error: result.error ?? failed.error };
  } catch {
    return failed;
  }
}

/** Put once in the root layout, inside ToastProvider. It needs no props and works on static pages. */
export function QueueProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<Snapshot>(start);
  const path = usePathname();
  const lastPath = useRef<string | null>(null);
  const toast = useToast();

  const change = useCallback(async (method: "POST" | "PATCH" | "DELETE", body: object) => {
    const result = await call(method, body);
    if (result.ok) setState({ ready: true, signedIn: true, ids: result.ids });
    else if (result.code === "signed_out") setState({ ready: true, signedIn: false, ids: [] });
    return result;
  }, []);

  const refresh = useCallback(async () => {
    try {
      const response = await fetch("/api/queue", { cache: "no-store" });
      if (!response.ok) return;
      const result = (await response.json()) as { signedIn: boolean; ids: string[] };
      setState({ ready: true, signedIn: result.signedIn, ids: result.ids });
      const pending = result.signedIn ? takePending() : null;
      if (!pending) return;
      const answer = await change("POST", { discIds: pending.discIds });
      if (!answer.ok) return toast({ text: answer.error, tone: "bad" });
      const discIds = Array.isArray(answer.added) ? answer.added : [];
      toast({ text: pending.text, action: discIds.length > 0 ? { label: "Undo", run: () => void change("DELETE", { discIds }) } : undefined });
    } catch {
      // Offline: the buttons still work and say so when they can't save.
    }
  }, [change, toast]);

  // Once per page load, and again when the member logs in or out: both happen on /my-account.
  useEffect(() => {
    const before = lastPath.current;
    lastPath.current = path;
    const account = (value: string) => value.startsWith("/my-account");
    if (before === null || (before !== path && (account(before) || account(path)))) void refresh();
  }, [path, refresh]);

  // Back from another site: the browser shows the page it kept, so the queue on it may be old, or somebody else has logged in since.
  useEffect(() => {
    const onReturn = (event: PageTransitionEvent) => { if (event.persisted) void refresh(); };
    addEventListener("pageshow", onReturn);
    return () => removeEventListener("pageshow", onReturn);
  }, [refresh]);

  const value = useMemo<QueueContextValue>(
    () => ({
      ...state,
      count: state.ids.length,
      has: (discId) => state.ids.includes(discId),
      add: (discId, place) => change("POST", { discId, place }),
      remove: (discId) => change("DELETE", { discId }),
      move: (discId, place) => change("PATCH", { discId, place }),
      swap: (discId, to) => change("PATCH", { discId, to }),
      addAll: (discIds) => change("POST", { discIds }),
      removeAll: (discIds) => change("DELETE", { discIds }),
      refresh,
    }),
    [state, change, refresh],
  );
  return <QueueContext.Provider value={value}>{children}</QueueContext.Provider>;
}
