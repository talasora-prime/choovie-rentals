import { eq } from "drizzle-orm";
import { db } from "@/db";
import { stripeEvents } from "@/db/schema";
import { applyStripeSubscriptionEvent } from "./subscription";

const ACKNOWLEDGED = new Set(["invoice.payment_failed", "invoice.payment_action_required"]);

export type AccountStripeEvent = {
  id: string;
  type: string;
  data: { object: Record<string, unknown> };
};

export type AccountStripeResult = { updated: boolean; duplicate: boolean };

async function alreadyProcessed(id: string): Promise<boolean> {
  const [row] = await db().select({ id: stripeEvents.id }).from(stripeEvents).where(eq(stripeEvents.id, id)).limit(1);
  return Boolean(row);
}

async function rememberEvent(id: string, type: string): Promise<void> {
  await db().insert(stripeEvents).values({ id, type }).onConflictDoNothing();
}

/**
 * Apply one signed account event. A repeated Stripe event id does not write again.
 * invoice.payment_failed and invoice.payment_action_required are acknowledged and do not
 * change plan access. Whether a failed payment removes discs is still an open policy.
 */
export async function receiveAccountWebhook(event: AccountStripeEvent): Promise<AccountStripeResult> {
  if (!event.id.startsWith("evt_")) return { updated: false, duplicate: false };
  if (await alreadyProcessed(event.id)) return { updated: false, duplicate: true };

  if (event.type === "checkout.session.completed" || event.type === "customer.subscription.created") {
    const result = await applyStripeSubscriptionEvent(event);
    await rememberEvent(event.id, event.type);
    return { updated: result.updated, duplicate: false };
  }

  if (event.type === "customer.subscription.updated" || event.type === "customer.subscription.deleted") {
    const result = await applyStripeSubscriptionEvent(event);
    await rememberEvent(event.id, event.type);
    return { updated: result.updated, duplicate: false };
  }

  if (ACKNOWLEDGED.has(event.type)) {
    await rememberEvent(event.id, event.type);
    return { updated: false, duplicate: false };
  }

  return { updated: false, duplicate: false };
}
