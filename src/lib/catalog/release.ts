// The one rule for "coming soon". Staff tick it; it ends by itself when the release day starts in Milwaukee.
// titles.comingSoon is only what staff ticked: ask here instead of reading the column, or a title stays "coming soon" for ever.
import { sql, type SQL } from "drizzle-orm";
import { titles } from "@/db/schema";
import { now, shopDay } from "@/lib/clock";

/** Release dates are stored as midnight UTC of the calendar day. */
export const releaseDay = (date: Date | null): string | null => date?.toISOString().slice(0, 10) ?? null;

/** Not out yet, so nobody can rent it. Without a date it stays so until staff change it. */
export function isComingSoon(title: { comingSoon: boolean; releaseDate: Date | null }, at = now()): boolean {
  const day = releaseDay(title.releaseDate);
  return title.comingSoon && (day === null || day > shopDay(at));
}

/** The same rule inside a query on titles. Never null, so it can be negated. */
export const comingSoonNow = (at = now()): SQL<boolean> =>
  sql<boolean>`(${titles.comingSoon} and (${titles.releaseDate} is null or ${titles.releaseDate}::date > ${shopDay(at)}::date))`;

/** The title is out: a normal title everywhere. */
export const isOut = (at = now()): SQL<boolean> => sql<boolean>`not ${comingSoonNow(at)}`;
