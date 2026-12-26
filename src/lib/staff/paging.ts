// Filters and pages of the staff lists live in the URL.
export const PAGE_SIZE = 50;

export type Search = Record<string, string | string[] | undefined>;

/** One trimmed value from the URL, never longer than 100 letters. */
export function one(search: Search, key: string): string {
  const value = search[key];
  return (Array.isArray(value) ? (value[0] ?? "") : (value ?? "")).trim().slice(0, 100);
}

/** The value when it is one of the allowed ones, else the first of them. */
export function pick<T extends string>(search: Search, key: string, allowed: readonly T[]): T {
  const value = one(search, key);
  return (allowed as readonly string[]).includes(value) ? (value as T) : allowed[0]!;
}

export function pageOf(search: Search): number {
  const page = Number(one(search, "page"));
  return Number.isInteger(page) && page > 0 && page < 100_000 ? page : 1;
}

/** A link to the same list with some values changed. Empty values disappear, and a new filter starts at page 1. */
export function listHref(path: string, search: Search, changes: Record<string, string | number | null>): string {
  const query = new URLSearchParams();
  for (const key of Object.keys(search)) if (key !== "page" && one(search, key)) query.set(key, one(search, key));
  for (const [key, value] of Object.entries(changes)) {
    if (value === null || value === "" || (key === "page" && value === 1)) query.delete(key);
    else query.set(key, String(value));
  }
  const text = query.toString();
  return text ? `${path}?${text}` : path;
}

export type Page<T> = { rows: T[]; total: number; page: number; pages: number };

export function toPage<T>(rows: T[], total: number, page: number): Page<T> {
  return { rows, total, page, pages: Math.max(1, Math.ceil(total / PAGE_SIZE)) };
}

/** For `ilike`: the text itself, not a pattern. */
export const contains = (text: string) => `%${text.replace(/[\\%_]/g, "\\$&")}%`;
