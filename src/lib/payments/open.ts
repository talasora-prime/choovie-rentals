// Payments that were started and never finished: the server stopped, or the member closed the page at their bank.
import { and, eq, like, lt, ne, or } from "drizzle-orm";
import { db } from "@/db";
import { payments } from "@/db/schema";
import { applyRenewal } from "@/lib/account/renewal";
import { applyPaidPlan, PlanError } from "@/lib/account/subscription";
import { audit } from "@/lib/audit";
import { now } from "@/lib/clock";
import { ask, markFailed, payFor } from "./index";

type PaymentRow = typeof payments.$inferSelect;
export type Finished = "applied" | "refunded" | "dropped";

/**
 * Bring one started payment to an end. Money that was taken gets what it was for, or goes back.
 * Money that was not taken can't be taken later. Safe to repeat.
 */
export async function finishPayment(row: PaymentRow): Promise<Finished> {
  const seen = row.reference ? await ask((cards) => cards.read(row.reference!)) : null;
  if (seen?.state !== "paid") {
    if (row.reference && seen?.state !== "cancelled") await ask((cards) => cards.cancel(row.reference!));
    await markFailed(row.id);
    return "dropped";
  }
  if (row.purpose === "subscription") {
    const { memberId, purpose, amountCents, description, idempotencyKey } = row;
    try {
      await payFor({ memberId, purpose, amountCents, description, idempotencyKey }, async (tx, paid) => {
        if (!idempotencyKey.startsWith("renewal:")) return applyPaidPlan(tx, memberId, seen.details, amountCents, paid);
        if (!(await applyRenewal(tx, memberId, idempotencyKey))) throw new PlanError("This month is not due anymore.");
      });
      return "applied";
    } catch (error) {
      if (!(error instanceof PlanError)) throw error;
    }
  }
  await ask((cards) => cards.refund(row.reference!));
  // The key becomes free again, and the refund stays in the member's records.
  await db().update(payments).set({ status: "refunded", idempotencyKey: `${row.idempotencyKey}:refunded:${row.reference}` }).where(and(eq(payments.id, row.id), eq(payments.status, "started")));
  await audit(db(), { actorId: null, action: "payment.refunded", entity: "payment", entityId: row.id, data: { amountCents: row.amountCents, why: "Paid, but the change could not be made" } });
  return "refunded";
}

const HOUR = 3_600_000;

// Fees are left alone: their own job asks again with the same key.
const ours = or(...["plan:%", "renewal:%", "shipping:%"].map((keys) => like(payments.idempotencyKey, keys)));

/** For the daily job. */
export async function finishOpenPayments(at: Date = now()): Promise<Record<Finished | "waiting", number>> {
  const counts = { applied: 0, refunded: 0, dropped: 0, waiting: 0 };
  const rows = await db()
    .select()
    .from(payments)
    .where(and(eq(payments.status, "started"), lt(payments.createdAt, new Date(at.getTime() - HOUR)), ours));
  for (const row of rows) counts[await finishPayment(row).catch(() => "waiting" as const)] += 1;
  return counts;
}

/** Before a member pays for a plan, any other open plan payment or renewal of theirs is brought to an end, so two are never paid. */
export async function finishOtherPlanPayments(memberId: string, idempotencyKey: string): Promise<boolean> {
  const rows = await db()
    .select()
    .from(payments)
    .where(and(eq(payments.memberId, memberId), eq(payments.status, "started"), eq(payments.purpose, "subscription"), ne(payments.idempotencyKey, idempotencyKey)));
  let applied = false;
  for (const row of rows) applied = (await finishPayment(row)) === "applied" || applied;
  return applied;
}
