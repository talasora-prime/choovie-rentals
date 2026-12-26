// What the daily job would find right now, so the person who starts it by hand knows what happens. Reads only.
import { and, count, eq, isNull, lte, ne } from "drizzle-orm";
import { db } from "@/db";
import { emailOutbox, subscriptions } from "@/db/schema";
import { now } from "@/lib/clock";
import { dueFees } from "@/lib/rentals/fees";
import { plansToRenew } from "@/lib/rentals/jobs";
import { boxesToWatch } from "@/lib/rentals/returns";

export type DailyPreview = { plans: number; ending: number; fees: number; boxes: number; emails: number };

export async function dailyPreview(at: Date = now()): Promise<DailyPreview> {
  const [plans, fees, boxes, [ending], [emails]] = await Promise.all([
    plansToRenew(at),
    dueFees(at),
    boxesToWatch(),
    db().select({ n: count() }).from(subscriptions).where(and(isNull(subscriptions.stripeSubscriptionId), ne(subscriptions.status, "cancelled"), eq(subscriptions.cancelAtPeriodEnd, true), lte(subscriptions.currentPeriodEnd, at))),
    db().select({ n: count() }).from(emailOutbox).where(eq(emailOutbox.status, "queued")),
  ]);
  return { plans: plans.length, ending: ending?.n ?? 0, fees: fees.length, boxes: boxes.length, emails: emails?.n ?? 0 };
}
