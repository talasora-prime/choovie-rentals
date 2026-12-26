// One place that knows the time, so tests can move it to day 16, 21, 28 and 60.
let fixed: Date | null = null;

export function now(): Date {
  return fixed ? new Date(fixed) : new Date();
}

/** Tests only. Pass null to go back to the real time. */
export function setClockForTests(value: Date | string | null): void {
  if (process.env.NODE_ENV === "production") throw new Error("The clock cannot be moved in production.");
  fixed = value === null ? null : new Date(value);
}

/** Choovie works on Milwaukee time. */
export const SHOP_TIME_ZONE = "America/Chicago";

const dayFormat = new Intl.DateTimeFormat("en-CA", { timeZone: SHOP_TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit" });

/** Calendar day in Milwaukee, as YYYY-MM-DD. */
export function shopDay(moment: Date): string {
  return dayFormat.format(moment);
}

/** Whole calendar days in Milwaukee between two moments. Not affected by daylight saving time. */
export function shopDaysBetween(from: Date, to: Date): number {
  return Math.round((Date.parse(`${shopDay(to)}T00:00:00Z`) - Date.parse(`${shopDay(from)}T00:00:00Z`)) / 86_400_000);
}

/** The calendar day that comes `days` after a moment, as YYYY-MM-DD. */
export function shopDayAfter(moment: Date, days: number): string {
  const day = new Date(`${shopDay(moment)}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() + days);
  return day.toISOString().slice(0, 10);
}
