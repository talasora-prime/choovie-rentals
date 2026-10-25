export type StoredDiscSelection = {
  mode: "default" | "explicit";
  lineIds: string[];
};

function storageKey(memberId: string): string {
  return `choovie-cart-selection:${memberId}`;
}

export function readDiscSelection(memberId: string): StoredDiscSelection | null {
  if (typeof window === "undefined" || !memberId) return null;
  try {
    const raw = window.localStorage.getItem(storageKey(memberId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { mode?: unknown; lineIds?: unknown };
    if ((parsed.mode !== "default" && parsed.mode !== "explicit") || !Array.isArray(parsed.lineIds)) return null;
    return {
      mode: parsed.mode,
      lineIds: parsed.lineIds.filter((id): id is string => typeof id === "string"),
    };
  } catch {
    return null;
  }
}

/** Returns false when storage is missing or refuses the write. The caller keeps the in-memory choice. */
export function writeDiscSelection(memberId: string, selection: StoredDiscSelection): boolean {
  if (typeof window === "undefined" || !memberId) return false;
  try {
    window.localStorage.setItem(storageKey(memberId), JSON.stringify(selection));
    return true;
  } catch {
    return false;
  }
}

/**
 * Technical default: every current line is selected until this member makes a choice.
 * An explicit choice does not gain discs added later.
 */
export function chosenDiscIds(memberId: string, lineIds: string[]): string[] {
  const stored = readDiscSelection(memberId);
  if (!stored || stored.mode === "default") return lineIds;
  const current = new Set(lineIds);
  return stored.lineIds.filter((id) => current.has(id));
}
