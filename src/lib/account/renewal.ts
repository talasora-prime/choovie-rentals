// A month that is over and not paid. The daily job (src/lib/rentals/jobs.ts) renews plans and tries a failed payment
// again for a few days. Here the member pays it now, with another card or with the confirmation their bank wants.
import { and, desc, eq, like } from "drizzle-orm";
import { db, type DbOrTx, type Tx } from "@/db";
import { payments, subscriptions } from "@/db/schema";
import { now, shopDay } from "@/lib/clock";
import type { Charge } from "@/lib/payments";
import { readLiveSubscription, type LiveSubscription } from "@/lib/rentals/state";
import { monthIsLongOver, monthIsOver, renewedPeriod } from "./period";

export type UnpaidMonth = { amountCents: number; planName: string; since: Date };

/** The job writes one key for each day it tries. Both use the same keys, so a month is never paid twice. */
const keyOf = (live: LiveSubscription) => `renewal:${live.id}:${live.periodEnd!.toISOString()}:`;

export async function findUnpaidMonth(memberId: string, reader: DbOrTx = db()): Promise<{ live: LiveSubscription; charge: Charge } | null> {
  const live = await readLiveSubscription(memberId, reader);
  if (!live || live.status !== "active" || live.cancelAtPeriodEnd || !monthIsOver(live)) return null;
  const [last] = await reader
    .select()
    .from(payments)
    .where(and(eq(payments.memberId, memberId), like(payments.idempotencyKey, `${keyOf(live)}%`)))
    .orderBy(desc(payments.createdAt))
    .limit(1);
  if (last?.status === "succeeded") return null;
  if (!last && !monthIsLongOver(live)) return null;
  const { plan } = live;
  const charge = last ?? { amountCents: plan.priceCents, description: `${plan.name}, monthly plan`, idempotencyKey: `${keyOf(live)}${shopDay(now())}` };
  return { live, charge: { memberId, purpose: "subscription", amountCents: charge.amountCents, description: charge.description, idempotencyKey: charge.idempotencyKey } };
}

/** Null when everything is paid, and while the job still has time to renew the plan. */
export async function readUnpaidMonth(memberId: string, reader: DbOrTx = db()): Promise<UnpaidMonth | null> {
  const unpaid = await findUnpaidMonth(memberId, reader);
  return unpaid && { amountCents: unpaid.charge.amountCents, planName: unpaid.live.plan.name, since: unpaid.live.periodEnd! };
}

/** Start the month a renewal paid for. False when that month is not due anymore: renewed, changed, paused or ended. */
export async function applyRenewal(tx: Tx, memberId: string, idempotencyKey: string): Promise<boolean> {
  const live = await readLiveSubscription(memberId, tx);
  if (!live?.periodEnd || live.status !== "active" || live.cancelAtPeriodEnd || !idempotencyKey.startsWith(keyOf(live))) return false;
  const [row] = await tx.select({ signedUp: subscriptions.createdAt }).from(subscriptions).where(eq(subscriptions.id, live.id));
  await tx.update(subscriptions).set(renewedPeriod({ periodEnd: live.periodEnd, signedUp: row!.signedUp })).where(eq(subscriptions.id, live.id));
  return true;
}
