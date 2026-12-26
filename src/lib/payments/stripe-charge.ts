import { desc, eq } from "drizzle-orm";
import Stripe from "stripe";
import { db, type DbOrTx } from "@/db";
import { paymentMethods, users } from "@/db/schema";
import { stripe } from "@/lib/stripe";
import type { CardAnswer, CardGateway } from "./index";

/** The member's default card, or their newest one. */
async function cardOf(memberId: string, reader: DbOrTx): Promise<{ customer: string; method: string } | null> {
  const [card] = await reader
    .select({ customer: users.stripeCustomerId, method: paymentMethods.stripePaymentMethodId })
    .from(paymentMethods)
    .innerJoin(users, eq(users.id, paymentMethods.userId))
    .where(eq(paymentMethods.userId, memberId))
    .orderBy(desc(paymentMethods.isDefault), desc(paymentMethods.createdAt))
    .limit(1);
  return card?.customer ? { customer: card.customer, method: card.method } : null;
}

function answerOf(intent: Stripe.PaymentIntent): CardAnswer {
  if (intent.livemode) throw new Error("Live payments are not accepted.");
  // An intent stays "succeeded" after a refund. Its charge knows.
  if (intent.latest_charge && typeof intent.latest_charge === "object" && intent.latest_charge.amount_refunded > 0) return { state: "refunded" };
  if (intent.status === "succeeded") return { state: "paid", amountCents: intent.currency === "usd" ? intent.amount_received : -1, details: intent.metadata };
  if (intent.status === "canceled") return { state: "cancelled" };
  if (intent.status === "requires_action" && intent.client_secret) return { state: "confirm", clientSecret: intent.client_secret };
  if (intent.status === "processing") throw new Error("The payment is still being processed.");
  return { state: "unpaid" };
}

/** Stripe's reasons in words that tell the member what to do. */
export function declineMessage(code: string | null | undefined): string {
  switch (code) {
    case "authentication_required":
      return "Your bank wants you to confirm this payment. Pay from My Account, or use another card.";
    case "insufficient_funds":
      return "Your card was declined because there isn't enough money on it. Use another card, or try again later.";
    case "expired_card":
      return "Your card has expired. Use another card.";
    case "incorrect_cvc":
    case "invalid_cvc":
      return "The security code isn't right. Check the card or use another one.";
    default:
      return "Your card was declined. Check the details or use another card.";
  }
}

export const stripeCards: CardGateway = {
  async open(charge, closed) {
    const card = await cardOf(charge.memberId, db());
    if (!card) return null;
    const intent = await stripe().paymentIntents.create(
      {
        amount: charge.amountCents,
        currency: "usd",
        customer: card.customer,
        allowed_payment_method_types: ["card"],
        description: charge.description,
        metadata: { ...charge.details, memberId: charge.memberId, purpose: charge.purpose, key: charge.idempotencyKey },
      },
      { idempotencyKey: ["choovie", charge.idempotencyKey, closed].filter(Boolean).join(":") },
    );
    return intent.id;
  },

  async read(reference) {
    const answer = answerOf(await stripe().paymentIntents.retrieve(reference, { expand: ["latest_charge"] }));
    // Waiting for the bank is not an answer about the money. A new try starts the confirmation again.
    return answer.state === "confirm" ? { state: "unpaid" } : answer;
  },

  async pay(reference, charge, { present, reader }) {
    const card = await cardOf(charge.memberId, reader);
    if (!card) return { state: "declined", error: "There is no card on your account. Add one under Payment methods." };
    try {
      return answerOf(await stripe().paymentIntents.confirm(reference, { payment_method: card.method, ...(present ? { use_stripe_sdk: true } : { off_session: true }) }));
    } catch (error) {
      if (error instanceof Stripe.errors.StripeCardError) return { state: "declined", error: declineMessage(error.decline_code ?? error.code) };
      if (error instanceof Stripe.errors.StripeInvalidRequestError) {
        if (error.code === "payment_intent_unexpected_state") return answerOf(await stripe().paymentIntents.retrieve(reference, { expand: ["latest_charge"] }));
        if (error.param === "payment_method") return { state: "declined", error: "This card can't be used anymore. Add it again, or use another one." };
      }
      throw error;
    }
  },

  async cancel(reference) {
    await stripe().paymentIntents.cancel(reference);
  },

  async refund(reference) {
    await stripe().refunds.create({ payment_intent: reference }, { idempotencyKey: `choovie:refund:${reference}` });
  },
};
