// What Stripe tells us after the member's browser went away. The route checks the signature. Nothing here trusts an
// amount or a member from the message alone: the payment is found by its id and read again from Stripe.
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { paymentMethods, payments, stripeEvents, users } from "@/db/schema";
import { keepUsedCard, saveCard } from "@/lib/payments/cards";
import { finishPayment } from "@/lib/payments/open";

export type StripeEvent = { id: string; type: string; data: { object: { id?: string; customer?: string | { id: string } | null } } };
export type EventResult = "done" | "repeated" | "ignored";

/** The events to choose for the webhook endpoint in Stripe. */
export const STRIPE_EVENTS = ["payment_intent.succeeded", "setup_intent.succeeded", "payment_method.detached"] as const;

/** Every step can run twice without harm. The event is noted after its work, so a failure is sent again by Stripe. */
export async function receiveStripeEvent(event: StripeEvent): Promise<EventResult> {
  const [seen] = await db().select({ id: stripeEvents.id }).from(stripeEvents).where(eq(stripeEvents.id, event.id)).limit(1);
  if (seen) return "repeated";
  const result = await handle(event);
  await db().insert(stripeEvents).values({ id: event.id, type: event.type }).onConflictDoNothing();
  return result;
}

async function handle(event: StripeEvent): Promise<EventResult> {
  const { id, customer } = event.data.object;
  if (!id) return "ignored";
  if (event.type === "payment_intent.succeeded") return finishPaidPayment(id);
  if (event.type === "setup_intent.succeeded") {
    const customerId = typeof customer === "string" ? customer : customer?.id;
    const [member] = customerId ? await db().select({ id: users.id }).from(users).where(eq(users.stripeCustomerId, customerId)).limit(1) : [];
    return member && (await saveCard(member.id, id)).ok ? "done" : "ignored";
  }
  if (event.type === "payment_method.detached") {
    const removed = await db().delete(paymentMethods).where(eq(paymentMethods.stripePaymentMethodId, id)).returning({ id: paymentMethods.id });
    return removed.length > 0 ? "done" : "ignored";
  }
  return "ignored";
}

/**
 * The member paid for a plan and closed the page at the bank. The plan starts now. A Priority Mail payment waits for
 * the checkout page to come back, and the daily job refunds it if it never does. A card that was typed in for a payment
 * is kept here when the page could not do it.
 */
async function finishPaidPayment(reference: string): Promise<EventResult> {
  const read = async () => (await db().select().from(payments).where(and(eq(payments.reference, reference), eq(payments.gateway, "stripe"))).limit(1))[0];
  let row = await read();
  // Paid after all, although an answer in between called it failed. Open again, so it is finished here or by the daily job.
  if (row?.status === "failed") {
    await db().update(payments).set({ status: "started" }).where(and(eq(payments.id, row.id), eq(payments.status, "failed")));
    row = await read();
  }
  const open = row?.status === "started" && row.idempotencyKey.startsWith("plan:");
  if (open) await finishPayment(row);
  if ((await read())?.status !== "succeeded") return open ? "done" : "ignored";
  await keepUsedCard(row!.memberId, reference);
  return "done";
}
