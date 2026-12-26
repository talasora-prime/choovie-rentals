import { now } from "@/lib/clock";

const DAY = 86_400_000;
/** The daily job has this long to renew a plan before an unpaid month stops new orders. */
const ALLOWANCE_MS = 2 * DAY;

type WithEnd = { periodEnd: Date | null };

/** The same day next month, or that month's last day. */
export function nextMonth(from: Date): Date {
  const next = new Date(from);
  next.setUTCMonth(next.getUTCMonth() + 1);
  if (next.getUTCDate() !== from.getUTCDate()) next.setUTCDate(0);
  return next;
}

export const monthIsOver = ({ periodEnd }: WithEnd) => Boolean(periodEnd && periodEnd <= now());
export const monthIsLongOver = ({ periodEnd }: WithEnd) => Boolean(periodEnd && now().getTime() - periodEnd.getTime() > ALLOWANCE_MS);

/** The month a renewal pays for. Paid late, it starts today: nobody pays for days they could not use. */
export function renewedPeriod(plan: { periodEnd: Date }) {
  const start = monthIsLongOver(plan) ? now() : plan.periodEnd;
  return { currentPeriodStart: start, currentPeriodEnd: nextMonth(start), ordersCountedFrom: start };
}
