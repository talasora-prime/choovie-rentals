"use client";

import { useEffect, useState } from "react";
import type { Suggestion } from "@/lib/suggests";

export type SearchStatus = "idle" | "loading" | "success" | "empty" | "error";
type State = { status: SearchStatus; items: Suggestion[]; total: number };
const IDLE: State = { status: "idle", items: [], total: 0 };

export function useLiveSearch(query: string, { minChars = 2, delay = 250, limit = 5 } = {}) {
  const [state, setState] = useState<State>(IDLE);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const q = query.trim();
    if (q.length < minChars) {
      setState(IDLE);
      return;
    }
    setState((s) => ({ ...s, status: "loading" }));
    const ctrl = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/search?q=${encodeURIComponent(q)}&limit=${limit}`, { signal: ctrl.signal });
        if (!res.ok) throw new Error(String(res.status));
        const data = (await res.json()) as { items: Suggestion[]; total: number };
        setState({ status: data.items.length ? "success" : "empty", items: data.items, total: data.total });
      } catch {
        if (!ctrl.signal.aborted) setState({ status: "error", items: [], total: 0 });
      }
    }, delay);
    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [query, minChars, delay, limit, attempt]);

  return { ...state, retry: () => setAttempt((a) => a + 1) };
}
