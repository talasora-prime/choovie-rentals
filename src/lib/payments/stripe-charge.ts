import { and, desc, eq } from "drizzle-orm";
import Stripe from "stripe";
import { paymentMethods, users } from "@/db/schema";
import { stripe } from "@/lib/stripe";
import type { StripeCharger } from "./index";

type Intents = Pick<Stripe["paymentIntents"], "create">;

export const NO_CARD = "There is no card on your account. Add one under Payment methods in My Account.";
export const DECLINED = "Your card was declined. Check the details or use another card.";

/** One charge to the member's default card, while they may not be there to confirm it. */
export const chargeSavedCard: StripeCharger = (charge, reader) => chargeCard(charge, reader, stripe().paymentIntents);

export async function chargeCard(charge: Parameters<StripeCharger>[0], reader: Parameters<StripeCharger>[1], intents: Intents): ReturnType<StripeCharger> {
  const [card] = await reader
    .select({ customer: users.stripeCustomerId, method: paymentMethods.stripePaymentMethodId })
    .from(paymentMethods)
    .innerJoin(users, eq(users.id, paymentMethods.userId))
    .where(and(eq(paymentMethods.userId, charge.memberId)))
    .orderBy(desc(paymentMethods.isDefault), desc(paymentMethods.createdAt))
    .limit(1);
  if (!card?.customer) return { ok: false, reference: null, error: NO_CARD };
  try {
    const intent = await intents.create(
      {
        amount: charge.amountCents,
        currency: "usd",
        customer: card.customer,
        payment_method: card.method,
        off_session: true,
        confirm: true,
        description: charge.description,
        metadata: { memberId: charge.memberId, purpose: charge.purpose, key: charge.idempotencyKey },
      },
      // A new card is a new try. The same card with the same key is the same payment.
      { idempotencyKey: `choovie:${charge.idempotencyKey}:${card.method}` },
    );
    if (intent.status === "succeeded" && intent.amount === charge.amountCents && intent.currency === "usd") return { ok: true, reference: intent.id };
    return { ok: false, reference: intent.id, error: "Your bank wants you to confirm this payment, which we can't do here. Use another card." };
  } catch (error) {
    if (error instanceof Stripe.errors.StripeCardError) return { ok: false, reference: error.payment_intent?.id ?? null, error: DECLINED };
    throw error;
  }
}
