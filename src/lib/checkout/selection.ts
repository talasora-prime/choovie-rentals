import type { CartLine } from "@/lib/cart/types";

const MAX_LINE_IDS = 30;
const LINE_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export type SelectionFailure = {
  ok: false;
  code: "selection_required" | "selection_invalid" | "selection_rejected" | "selection_mismatch" | "selection_pending";
  error: string;
};

function fail(code: SelectionFailure["code"], error: string): SelectionFailure {
  return { ok: false, code, error };
}

/** Parses an explicit disc selection. An empty or missing value never means the whole cart. */
export function parseLineIds(value: unknown): { ok: true; ids: string[] } | SelectionFailure {
  if (value == null) return fail("selection_required", "Choose at least one disc to check out.");
  if (!Array.isArray(value)) return fail("selection_invalid", "Choose the discs to check out.");
  if (value.length === 0) return fail("selection_required", "Choose at least one disc to check out.");
  if (value.length > MAX_LINE_IDS) return fail("selection_invalid", "Choose fewer discs to check out.");
  const ids: string[] = [];
  for (const item of value) {
    if (typeof item !== "string") return fail("selection_invalid", "Choose the discs to check out.");
    const id = item.trim();
    if (!LINE_ID.test(id)) return fail("selection_invalid", "Choose the discs to check out.");
    if (ids.includes(id)) return fail("selection_invalid", "Choose each disc once.");
    ids.push(id);
  }
  return { ok: true, ids };
}

export function sameLineSet(lines: { id: string }[], ids: readonly string[]): boolean {
  if (lines.length !== ids.length) return false;
  const wanted = new Set(ids);
  return lines.every((line) => wanted.has(line.id));
}

/** Keeps cart order and the server price. Any id outside this member's cart is rejected. */
export function selectMemberLines(cart: CartLine[], ids: readonly string[]): { ok: true; lines: CartLine[] } | SelectionFailure {
  const wanted = new Set(ids);
  const lines = cart.filter((line) => wanted.has(line.id)).map((line) => ({ ...line, priceCents: 0 as const }));
  if (lines.length !== ids.length) {
    return fail("selection_rejected", "Choose discs that are still in your cart.");
  }
  return { ok: true, lines };
}

export function parseLineQuery(value: string | string[] | undefined):
  | { status: "absent" }
  | { status: "invalid"; error: string }
  | { status: "ready"; ids: string[] } {
  if (value == null) return { status: "absent" };
  const raw = (Array.isArray(value) ? value.join(",") : value).trim();
  if (!raw) return { status: "absent" };
  const parsed = parseLineIds(raw.split(",").map((item) => item.trim()).filter(Boolean));
  if (!parsed.ok) return { status: "invalid", error: parsed.error };
  return { status: "ready", ids: parsed.ids };
}
