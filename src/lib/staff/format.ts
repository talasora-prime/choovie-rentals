// Dates for people, always in Milwaukee time.
import { SHOP_TIME_ZONE, shopDay } from "@/lib/clock";

const dayFormat = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", weekday: "short", month: "short", day: "numeric", year: "numeric" });
const timeFormat = new Intl.DateTimeFormat("en-US", { timeZone: SHOP_TIME_ZONE, month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });

/** "Wed, Mar 3, 2027" for a moment or a YYYY-MM-DD day. */
export function dayText(value: Date | string): string {
  return dayFormat.format(new Date(`${typeof value === "string" ? value : shopDay(value)}T00:00:00Z`));
}

/** "Mar 3, 2027, 9:15 AM" */
export function timeText(value: Date): string {
  return timeFormat.format(value);
}

const longFormat = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "long", day: "numeric", year: "numeric" });

/** "March 3, 2027", for emails. */
export function longDayText(value: Date | string): string {
  return longFormat.format(new Date(`${typeof value === "string" ? value : shopDay(value)}T00:00:00Z`));
}
