// The fees and renewals we charge without the member looking, and what happens to a payment whose debt is gone: the disc came
// back, or the plan was changed, paused or cancelled before the answer was in. Money that was taken goes back.
// Money that was not taken cannot be taken later.
import { and, eq, like, or } from "drizzle-orm";
import { db } from "@/db";
import { fees, payments, plans, subscriptions } from "@/db/schema";
import { finishPayment } from "@/lib/payments/open";
import type { Database } from "@/lib/staff/box-tx";

/** One notice is one debt. Staff can open a waived fee again with a new notice, and that is a new debt. */
export const feeKey = (fee: { id: string; notifiedAt: Date | null }) => `fee:${fee.id}:${fee.notifiedAt?.toISOString()}`;

/** One paid month is one debt. The day of the try comes after it. */
export const renewalPrefix = (subscriptionId: string, periodEnd: Date) => `renewal:${subscriptionId}:${periodEnd.toISOString()}:`;

type Payment = typeof payments.$inferSelect;

async function stillOwed(row: Payment, database: Database): Promise<boolean> {
  const [kind, id] = row.idempotencyKey.split(":") as [string, string];
  if (kind === "fee") {
    const [fee] = await database.select().from(fees).where(eq(fees.id, id));
    return fee?.status === "notified" && feeKey(fee) === row.idempotencyKey;
  }
  const [found] = await database.select({ sub: subscriptions, priceCents: plans.priceCents }).from(subscriptions).innerJoin(plans, eq(plans.id, subscriptions.planId)).where(eq(subscriptions.id, id));
  const end = found?.sub.currentPeriodEnd;
  return Boolean(found && end && found.sub.status === "active" && !found.sub.cancelAtPeriodEnd && found.priceCents === row.amountCents && row.idempotencyKey.startsWith(renewalPrefix(id, end)));
}

export type Closed = { dropped: number; refunded: number; waiting: number };

/** For the daily job. A payment that is still owed is left alone: its own step asks again with the same key. */
export async function closeMootPayments(database: Database = db()): Promise<Closed> {
  const n: Closed = { dropped: 0, refunded: 0, waiting: 0 };
  const rows = await database
    .select()
    .from(payments)
    .where(and(eq(payments.status, "started"), or(like(payments.idempotencyKey, "fee:%"), like(payments.idempotencyKey, "renewal:%"))));
  for (const row of rows) {
    if (await stillOwed(row, database)) continue;
    const result = await finishPayment(row).catch(() => "waiting" as const);
    if (result !== "applied") n[result] += 1;
  }
  return n;
}

/** The bank wants the member to confirm, but nobody is looking at a page. So this try is over. */
export async function closePayment(id: string, database: Database = db()): Promise<void> {
  const [row] = await database.select().from(payments).where(and(eq(payments.id, id), eq(payments.status, "started")));
  if (row) await finishPayment(row).catch(() => undefined); // Without an answer the next daily job closes it.
}
