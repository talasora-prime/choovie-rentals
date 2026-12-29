// Payments that were started and never finished: the server stopped, or the member closed the page at their bank.
import { and, eq, like, lt, ne, or } from "drizzle-orm";
import { db, type Tx } from "@/db";
import { payments } from "@/db/schema";
import { applyRenewal } from "@/lib/account/renewal";
import { applyPaidPlan, PlanError } from "@/lib/account/subscription";
import { audit } from "@/lib/audit";
import { now } from "@/lib/clock";
import { lockMember } from "@/lib/rentals/lock";
import { tryToKeepCard } from "./cards";
import { ask, checkAmount, refundedKey } from "./index";

type PaymentRow = typeof payments.$inferSelect;
export type Finished = "applied" | "refunded" | "dropped";

/**
 * Bring one started payment to an end. Money that was taken gets what it was for, or goes back.
 * Money that was not taken can't be taken later. Safe to repeat, and safe beside a member who pays right now: both hold
 * the member lock, and whoever comes second finds the payment closed.
 */
export async function finishPayment(row: Pick<PaymentRow, "id" | "memberId" | "reference">): Promise<Finished> {
  const finished = await settle(row);
  if (finished === "applied") await tryToKeepCard(row.memberId, row.reference);
  return finished;
}

async function settle({ id, memberId }: Pick<PaymentRow, "id" | "memberId">): Promise<Finished> {
  return db().transaction(async (tx) => {
    await lockMember(tx, memberId);
    const [row] = await tx.select().from(payments).where(and(eq(payments.id, id), eq(payments.status, "started"))).for("update");
    if (!row) return "dropped";
    const { reference } = row;
    if (!reference) {
      // The card company was never reached. That is not a declined card, so nothing stays behind.
      await tx.delete(payments).where(eq(payments.id, id));
      return "dropped";
    }
    const seen = await ask((cards) => cards.read(reference));
    if (seen.state === "paid") {
      checkAmount(seen.amountCents, row.amountCents, row.idempotencyKey);
      if (await applied(tx, row, seen.details)) {
        await tx.update(payments).set({ status: "succeeded" }).where(eq(payments.id, id));
        return "applied";
      }
      await ask((cards) => cards.refund(reference));
    }
    if (seen.state === "paid" || seen.state === "refunded") {
      await tx.update(payments).set({ status: "refunded", refundedCents: row.amountCents, idempotencyKey: refundedKey(row.idempotencyKey, reference) }).where(eq(payments.id, id));
      await audit(tx, { actorId: null, action: "payment.refunded", entity: "payment", entityId: id, data: { amountCents: row.amountCents, why: "Paid, but the change could not be made" } });
      return "refunded";
    }
    if (seen.state !== "cancelled") await ask((cards) => cards.cancel(reference));
    await tx.update(payments).set({ status: "failed" }).where(eq(payments.id, id));
    return "dropped";
  });
}

/** Give the member the plan or the month they paid for. False when that is not possible anymore. */
async function applied(tx: Tx, row: PaymentRow, details: Record<string, string>): Promise<boolean> {
  if (row.purpose !== "subscription") return false;
  if (row.idempotencyKey.startsWith("renewal:")) return applyRenewal(tx, row.memberId, row.idempotencyKey);
  try {
    // A savepoint, so a refused change leaves nothing behind.
    await tx.transaction((inner) => applyPaidPlan(inner, row.memberId, details, row.amountCents, true));
    return true;
  } catch (error) {
    if (error instanceof PlanError) return false;
    throw error;
  }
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
