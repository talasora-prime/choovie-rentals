"use client";

import { usePathname } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useToast } from "@/components/ui/Toast";

export type QueueAnswer = { ok: true; ids: string[]; added?: boolean } | { ok: false; code: string; error: string };
type Snapshot = { ready: boolean; signedIn: boolean; ids: string[] };
type QueueContextValue = Snapshot & {
  count: number;
  has: (discId: string) => boolean;
  add: (discId: string, place?: number) => Promise<QueueAnswer>;
  remove: (discId: string) => Promise<QueueAnswer>;
  move: (discId: string, place: number) => Promise<QueueAnswer>;
  refresh: () => Promise<void>;
};

const failed = { ok: false as const, code: "failed", error: "We couldn't save that. Check your connection and try again." };
const start: Snapshot = { ready: false, signedIn: false, ids: [] };
const QueueContext = createContext<QueueContextValue>({
  ...start, count: 0, has: () => false, add: async () => failed, remove: async () => failed, move: async () => failed, refresh: async () => {},
});

/** Which discs are in the member's queue, and the changes to it. Works on every page. */
export const useQueue = () => useContext(QueueContext);

const PENDING = "choovie-add-after-login";

/** Remember the disc a visitor tapped, so it is in the queue after login. */
export function addAfterLogin(discId: string, name: string): void {
  try {
    sessionStorage.setItem(PENDING, JSON.stringify({ discId, name }));
  } catch {
    // Storage is blocked: the visitor taps once more after login.
  }
}

function takePending(): { discId: string; name: string } | null {
  try {
    const saved = JSON.parse(sessionStorage.getItem(PENDING) ?? "null") as { discId?: unknown; name?: unknown } | null;
    if (typeof saved?.discId !== "string" || typeof saved.name !== "string") return null;
    sessionStorage.removeItem(PENDING);
    return { discId: saved.discId, name: saved.name };
  } catch {
    return null;
  }
}

async function call(method: "POST" | "PATCH" | "DELETE", body: object): Promise<QueueAnswer> {
  try {
    const response = await fetch("/api/queue", { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const result = (await response.json()) as { ids?: string[]; added?: boolean; code?: string; error?: string };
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
      const added = await change("POST", { discId: pending.discId });
      if (!added.ok) return toast({ text: added.error, tone: "bad" });
      toast({
        text: `${pending.name} is in your queue`,
        action: added.added ? { label: "Undo", run: () => void change("DELETE", { discId: pending.discId }) } : undefined,
      });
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

  const value = useMemo<QueueContextValue>(
    () => ({
      ...state,
      count: state.ids.length,
      has: (discId) => state.ids.includes(discId),
      add: (discId, place) => change("POST", { discId, place }),
      remove: (discId) => change("DELETE", { discId }),
      move: (discId, place) => change("PATCH", { discId, place }),
      refresh,
    }),
    [state, change, refresh],
  );
  return <QueueContext.Provider value={value}>{children}</QueueContext.Provider>;
}
