// Reading staff forms. What the browser sends is never trusted, only turned into plain values.
import { shopDay } from "@/lib/clock";

/** What a staff form shows after a click. */
export type AnswerLink = { href: string; label: string; newTab?: boolean };
export type FormAnswer = { ok: boolean; message: string; link?: AnswerLink } | null;
/** `undo` holds the fields for the action that takes the change back. Missing when that would not be honest any more. */
export type UndoAnswer = (NonNullable<FormAnswer> & { undo?: Record<string, string> }) | null;

export const text = (form: FormData, key: string): string => {
  const value = form.get(key);
  return typeof value === "string" ? value.trim() : "";
};
export const checked = (form: FormData, key: string): boolean => form.get(key) !== null;
/** Empty stays null. Anything that is not a whole number becomes NaN, which every rule refuses. */
export const wholeOrNull = (form: FormData, key: string): number | null => {
  const value = text(form, key);
  return value === "" ? null : /^\d{1,9}$/.test(value) ? Number(value) : Number.NaN;
};
/** "Drama, Crime" or one per line. */
export const list = (form: FormData, key: string): string[] => text(form, key).split(/[,\n]/).map((item) => item.trim()).filter(Boolean);

/** "$29.99", "29.99" or "30" in cents, else NaN. */
export function cents(value: string): number {
  const match = /^\$?\s*(\d{1,6})(?:\.(\d{1,2}))?$/.exec(value.trim());
  return match ? Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0")) : Number.NaN;
}

/** The first moment of a Milwaukee day. */
export function startOfShopDay(day: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  return ["05", "06"].map((hour) => new Date(`${day}T${hour}:00:00Z`)).find((at) => !Number.isNaN(at.getTime()) && shopDay(at) === day && shopDay(new Date(at.getTime() - 1)) < day) ?? null;
}

/** The moment a Milwaukee day is over. */
export function endOfShopDay(day: string): Date | null {
  const start = startOfShopDay(day);
  return start && startOfShopDay(shopDay(new Date(start.getTime() + 30 * 3_600_000)));
}
