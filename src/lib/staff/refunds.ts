// Money back to the card a member paid with. Only the money: their plan, orders and fees stay as they are.
import { eq } from "drizzle-orm";
import { db, type Tx } from "@/db";
import { payments } from "@/db/schema";
import { audit } from "@/lib/audit";
import { queueEmail } from "@/lib/outbox";
import { ask, NoAnswer, refundedKey } from "@/lib/payments";
import { dollars } from "@/lib/plans";
import { lockMember } from "@/lib/rentals/lock";
import { change, emailOf, isId, Refused, type Actor, type Database, type Done, type No } from "./box-tx";
import { NOTE_LIMIT } from "./payment-notes";

type Payment = typeof payments.$inferSelect;
export const refundable = (payment: Pick<Payment, "status" | "amountCents" | "refundedCents">) => (payment.status === "succeeded" ? payment.amountCents - payment.refundedCents : 0);

/** A payment that went back completely gives its key back, so the member can pay for the same thing again (see payments/index.ts). */
const save = (tx: Tx, payment: Payment, refundedCents: number) =>
  tx
    .update(payments)
    .set({ refundedCents, ...(refundedCents === payment.amountCents ? { status: "refunded" as const, idempotencyKey: refundedKey(payment.idempotencyKey, payment.reference ?? payment.id) } : {}) })
    .where(eq(payments.id, payment.id));

/** `seen`: what had gone back when the form was made, so two people, or two clicks, never refund the same money twice. */
export async function refundPayment(actor: Actor, input: { paymentId: string; amountCents: number; seen: number; reason: string }, database: Database = db()): Promise<Done | No> {
  try {
    return await change(database, async (tx): Promise<Done> => {
      const [found] = isId(input.paymentId) ? await tx.select({ memberId: payments.memberId }).from(payments).where(eq(payments.id, input.paymentId)) : [];
      if (!found) throw new Refused("This payment does not exist.");
      await lockMember(tx, found.memberId);
      const [payment] = await tx.select().from(payments).where(eq(payments.id, input.paymentId)).for("update");
      if (payment?.status === "refunded") throw new Refused("This payment already went back completely.");
      if (payment?.status !== "succeeded") throw new Refused("Only a paid payment can be refunded.");
      if (input.seen !== payment.refundedCents) throw new Refused(`Someone else just refunded this payment. ${dollars(payment.refundedCents)} went back so far. Load the page again.`);
      const reason = input.reason.trim();
      if (!reason) throw new Refused("Write why, for the next person who looks at this payment.");
      if (reason.length > NOTE_LIMIT) throw new Refused(`Use at most ${NOTE_LIMIT} characters.`);
      const left = refundable(payment);
      if (!Number.isInteger(input.amountCents) || input.amountCents < 1 || input.amountCents > left) throw new Refused(`Enter an amount up to ${dollars(left)}.`);

      const { reference } = payment;
      if (payment.gateway === "stripe") {
        if (!reference) throw new Refused("Stripe has no payment for this one.");
        // Somebody may have used the Stripe Dashboard, or an earlier answer got lost. Then take that over first, and send nothing.
        const before = await ask((cards) => cards.refunded(reference));
        if (before > payment.refundedCents) {
          await save(tx, payment, Math.min(before, payment.amountCents));
          await audit(tx, { actorId: actor.id, action: "payment.refund_seen", entity: "payment", entityId: payment.id, data: { payment: payment.description, amountCents: before - payment.refundedCents } });
          return { ok: true, repeat: true, message: `Stripe says ${dollars(before)} already went back, so nothing was sent now. It is noted here.` };
        }
        await ask((cards) => cards.refund(reference, { amountCents: input.amountCents, before }));
      }
      const refundedCents = payment.refundedCents + input.amountCents;
      await save(tx, payment, refundedCents);
      await audit(tx, { actorId: actor.id, action: "payment.refunded", entity: "payment", entityId: payment.id, data: { payment: payment.description, amountCents: input.amountCents, note: reason } });
      await queueEmail(tx, {
        kind: "payment_refunded", to: await emailOf(tx, payment.memberId), memberId: payment.memberId, dedupeKey: `refund:${payment.id}:${refundedCents}`,
        data: { amountCents: input.amountCents, paidCents: payment.amountCents, description: payment.description },
      });
      return { ok: true, message: `${dollars(input.amountCents)} ${payment.gateway === "stripe" ? "is on its way back to the card" : "is marked as refunded. No money moves in the preview"}.` };
    });
  } catch (error) {
    // Asking again is safe: Stripe is asked first what already went back.
    if (error instanceof NoAnswer) return { ok: false, message: "Stripe gave no clear answer. Try again in a minute: the money never goes back twice." };
    throw error;
  }
}
