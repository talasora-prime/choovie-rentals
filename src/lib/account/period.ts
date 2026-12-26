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

/**
 * One month later on the member's sign-up day, or on the last day of a shorter month: Jan 31, Feb 28, Mar 31.
 * A plan change can start the month on another day. Then that day counts.
 */
export function nextPeriodEnd(end: Date, signedUp: Date): Date {
  const clamp = (year: number, month: number, day: number) => Math.min(day, new Date(Date.UTC(year, month + 1, 0)).getUTCDate());
  const [year, month] = [end.getUTCFullYear(), end.getUTCMonth()];
  const onSignUpDay = clamp(year, month, signedUp.getUTCDate()) === end.getUTCDate();
  const next = new Date(end);
  next.setUTCDate(1);
  next.setUTCMonth(month + 1);
  next.setUTCDate(clamp(next.getUTCFullYear(), next.getUTCMonth(), onSignUpDay ? signedUp.getUTCDate() : end.getUTCDate()));
  return next;
}

/** The month a renewal pays for. Paid late, it starts today: nobody pays for days they could not use. */
export function renewedPeriod(plan: { periodEnd: Date; signedUp: Date }) {
  const late = monthIsLongOver(plan);
  const start = late ? now() : plan.periodEnd;
  return { currentPeriodStart: start, currentPeriodEnd: late ? nextMonth(start) : nextPeriodEnd(start, plan.signedUp), ordersCountedFrom: start };
}
