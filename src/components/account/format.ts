// Dates and money as docs/COPY.md writes them. Days are Milwaukee calendar days.
import { SHOP_TIME_ZONE } from "@/lib/clock";

const long = new Intl.DateTimeFormat("en-US", { timeZone: SHOP_TIME_ZONE, year: "numeric", month: "long", day: "numeric" });
const short = new Intl.DateTimeFormat("en-US", { timeZone: SHOP_TIME_ZONE, month: "short", day: "numeric" });
const shortWithYear = new Intl.DateTimeFormat("en-US", { timeZone: SHOP_TIME_ZONE, year: "numeric", month: "short", day: "numeric" });

/** A calendar day such as "2027-01-22" as a moment in the middle of that day, so no time zone can move it. */
const moment = (day: Date | string) => (typeof day === "string" ? new Date(`${day}T18:00:00Z`) : day);

/** January 22, 2027 */
export const longDay = (day: Date | string) => long.format(moment(day));
/** Jan 22 */
export const shortDay = (day: Date | string) => short.format(moment(day));
/** Jan 22, 2027 */
export const tableDay = (day: Date | string) => shortWithYear.format(moment(day));

export const plural = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;

export const trackingUrl = (number: string) => `https://tools.usps.com/go/TrackConfirmAction?tLabels=${encodeURIComponent(number)}`;
