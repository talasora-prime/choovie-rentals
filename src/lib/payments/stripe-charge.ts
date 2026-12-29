import { desc, eq } from "drizzle-orm";
import Stripe from "stripe";
import { db, type DbOrTx } from "@/db";
import { paymentMethods, users } from "@/db/schema";
import { stripe } from "@/lib/stripe";
import { cardFrom, ENTER_AGAIN, ensureStripeCustomer } from "./cards";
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
  async open(charge, closed, newCard) {
    const customer = newCard ? await ensureStripeCustomer(charge.memberId) : (await cardOf(charge.memberId, db()))?.customer;
    if (!customer) return null;
    const intent = await stripe().paymentIntents.create(
      {
        amount: charge.amountCents,
        currency: "usd",
        customer,
        allowed_payment_method_types: ["card"],
        description: charge.description,
        metadata: { ...charge.details, memberId: charge.memberId, purpose: charge.purpose, key: charge.idempotencyKey },
      },
      { idempotencyKey: ["choovie", charge.idempotencyKey, closed].filter(Boolean).join(":") },
    );
    return intent.id;
  },

  async read(reference) {
    // "confirm" is not an answer about the money: a new try starts the confirmation again, and only a cancelled payment can't be paid any more.
    return answerOf(await stripe().paymentIntents.retrieve(reference, { expand: ["latest_charge"] }));
  },

  async pay(reference, charge, { present, token, reader }) {
    const card = token ? null : await cardOf(charge.memberId, reader);
    if (!token && !card) return { state: "declined", error: "There is no card on your account. Add one under Payment methods." };
    try {
      // Paying with a typed card also asks the bank to allow the next months, so it is confirmed once.
      const how = token ? ({ confirmation_token: token, setup_future_usage: "off_session" } as const) : { payment_method: card!.method };
      return answerOf(await stripe().paymentIntents.confirm(reference, { ...how, ...(present ? { use_stripe_sdk: true } : { off_session: true }) }));
    } catch (error) {
      if (error instanceof Stripe.errors.StripeCardError) return { state: "declined", error: declineMessage(error.decline_code ?? error.code) };
      if (error instanceof Stripe.errors.StripeInvalidRequestError) {
        if (error.code === "payment_intent_unexpected_state") return answerOf(await stripe().paymentIntents.retrieve(reference, { expand: ["latest_charge"] }));
        if (error.param === "confirmation_token" || error.code === "payment_intent_confirmation_token_invalid") return { state: "declined", error: ENTER_AGAIN };
        if (error.param === "payment_method") return { state: "declined", error: "This card can't be used anymore. Add it again, or use another one." };
      }
      throw error;
    }
  },

  async usedCard(reference) {
    const intent = await stripe().paymentIntents.retrieve(reference, { expand: ["payment_method"] });
    const paid = !intent.livemode && intent.status === "succeeded" && intent.setup_future_usage === "off_session";
    return paid && intent.payment_method && typeof intent.payment_method === "object" ? cardFrom(intent.payment_method) : null;
  },

  async cancel(reference) {
    await stripe().paymentIntents.cancel(reference);
  },

  async refund(reference, part) {
    await stripe().refunds.create(
      { payment_intent: reference, ...(part ? { amount: part.amountCents } : {}) },
      { idempotencyKey: ["choovie:refund", reference, ...(part ? [part.before, part.amountCents] : [])].join(":") },
    );
  },

  async refunded(reference) {
    const intent = await stripe().paymentIntents.retrieve(reference, { expand: ["latest_charge"] });
    if (intent.livemode) throw new Error("Live payments are not accepted.");
    return intent.latest_charge && typeof intent.latest_charge === "object" ? intent.latest_charge.amount_refunded : 0;
  },
};
