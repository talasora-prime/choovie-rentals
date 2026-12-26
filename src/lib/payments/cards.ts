// Saved cards. The card number goes from the browser straight to Stripe. We keep the brand, the last four digits and the date.
import { and, desc, eq, sql } from "drizzle-orm";
import type Stripe from "stripe";
import { db } from "@/db";
import { paymentMethods, stripeEvents, users } from "@/db/schema";
import { allowCardTry } from "@/lib/auth/limits";
import { now } from "@/lib/clock";
import { isUuid } from "@/lib/queue/discs";
import { lockMember } from "@/lib/rentals/lock";
import { readLiveSubscription } from "@/lib/rentals/state";
import { stripe, stripeTestConfigured } from "@/lib/stripe";
import { ask, gatewayName, type StripeCard } from "./index";
import { paymentsState, UNAVAILABLE } from "./mode";

export type SavedCard = { id: string; brand: string; last4: string; expMonth: number; expYear: number; isDefault: boolean };
export type CardResult = { ok: true } | { ok: false; error: string };

export const ENTER_AGAIN = "Your card details didn't reach us. Enter your card again.";
const TOO_MANY = "Too many cards tried. Wait an hour, then try again.";
const NOT_SAVED = "We couldn't save that card. Check your connection and try again.";
/** Noted next to the Stripe messages. Stripe gives a card that is added again a new id, so this never blocks one. */
const removedKey = (method: string) => `removed:${method}`;
const notConnected = () => (paymentsState().mode === "off" ? UNAVAILABLE : "Payments are not connected, so there is no card to save.");
const no = (error: string) => ({ ok: false as const, error });

const columns = { id: paymentMethods.id, brand: paymentMethods.brand, last4: paymentMethods.last4, expMonth: paymentMethods.expMonth, expYear: paymentMethods.expYear, isDefault: paymentMethods.isDefault };

/** The card we charge comes first. */
export async function listCards(memberId: string): Promise<SavedCard[]> {
  return db().select(columns).from(paymentMethods).where(eq(paymentMethods.userId, memberId)).orderBy(desc(paymentMethods.isDefault), desc(paymentMethods.createdAt));
}

/** One Stripe customer per member, also when two requests arrive together. */
export async function ensureStripeCustomer(memberId: string): Promise<string> {
  const read = async () => (await db().select({ id: users.stripeCustomerId, name: users.name, username: users.username }).from(users).where(eq(users.id, memberId)).limit(1))[0];
  const member = await read();
  if (!member) throw new Error("This member does not exist.");
  if (member.id) return member.id;
  // No email address goes to Stripe, so Stripe never writes to a member.
  const customer = await stripe().customers.create({ name: member.name?.trim() || member.username, metadata: { memberId } }, { idempotencyKey: `choovie:customer:${memberId}` });
  await db().update(users).set({ stripeCustomerId: customer.id }).where(and(eq(users.id, memberId), sql`${users.stripeCustomerId} is null`));
  return (await read())!.id!;
}

/** Step 1: ask Stripe to get ready for a card. Nothing is charged. */
export async function startCardSetup(memberId: string): Promise<{ ok: true; clientSecret: string } | { ok: false; error: string }> {
  if (!stripeTestConfigured()) return no(notConnected());
  if (!(await allowCardTry(memberId))) return no(TOO_MANY);
  try {
    const intent = await stripe().setupIntents.create({ customer: await ensureStripeCustomer(memberId), usage: "off_session", allowed_payment_method_types: ["card"], metadata: { memberId } });
    return intent.client_secret ? { ok: true, clientSecret: intent.client_secret } : no(NOT_SAVED);
  } catch {
    return no(NOT_SAVED);
  }
}

/** Before a payment with a card that was typed in. The token comes from the browser. Says why not, or null. */
export async function refuseTypedCard(memberId: string, token: unknown): Promise<string | null> {
  if (typeof token !== "string" || !/^ctoken_\w+$/.test(token)) return ENTER_AGAIN;
  return (await allowCardTry(memberId)) ? null : TOO_MANY;
}

/** What we keep of a card. Null when it is not a card. */
export function cardFrom(method: Stripe.PaymentMethod): StripeCard | null {
  if (!method.card) return null;
  const { brand, last4, exp_month: expMonth, exp_year: expYear } = method.card;
  return { method: method.id, customer: (typeof method.customer === "string" ? method.customer : method.customer?.id) ?? null, brand, last4, expMonth, expYear };
}

/**
 * After a payment with a typed card: it is the member's card from now on. The page does this, and Stripe's message does it again
 * in case the page went away. Throws when Stripe doesn't answer; the payment itself never depends on it.
 */
export async function keepUsedCard(memberId: string, reference: string | null): Promise<void> {
  if (!reference || gatewayName() !== "stripe") return;
  const card = await ask((cards) => cards.usedCard(reference));
  if (card && !(await storeCard(memberId, card)).ok) console.error("The card of a payment was not kept.");
}

/** The same, where Stripe's message is there to finish it. */
export const tryToKeepCard = (memberId: string, reference: string | null) => keepUsedCard(memberId, reference).catch(() => console.error("The card of a payment is not kept yet."));

export type ReadSetup = (id: string) => Promise<Stripe.SetupIntent>;
const readSetup: ReadSetup = (id) => stripe().setupIntents.retrieve(id, { expand: ["payment_method"] });

/** Step 3, after the browser confirmed the card with Stripe. Everything about the card is read from Stripe, not from the browser. */
export async function saveCard(memberId: string, setupIntentId: unknown, read: ReadSetup = readSetup): Promise<CardResult> {
  if (!stripeTestConfigured()) return no(notConnected());
  if (typeof setupIntentId !== "string" || !/^seti_\w+$/.test(setupIntentId)) return no(NOT_SAVED);
  let intent: Stripe.SetupIntent;
  try {
    intent = await read(setupIntentId);
  } catch {
    return no(NOT_SAVED);
  }
  const customer = typeof intent.customer === "string" ? intent.customer : intent.customer?.id;
  const card = intent.payment_method && typeof intent.payment_method === "object" ? cardFrom(intent.payment_method) : null;
  const [member] = await db().select({ customer: users.stripeCustomerId }).from(users).where(eq(users.id, memberId)).limit(1);
  if (intent.livemode || !customer || customer !== member?.customer) return no("That card belongs to another account.");
  if (intent.status !== "succeeded" || !card) return no("Your bank didn't confirm this card. Try again, or use another card.");
  return storeCard(memberId, card);
}

async function storeCard(memberId: string, { customer, method, ...card }: StripeCard): Promise<CardResult> {
  return db().transaction(async (tx) => {
    await lockMember(tx, memberId);
    // Stripe can tell about a new card days late. By then the card may be gone from the customer, or removed here.
    const [member] = await tx.select({ customer: users.stripeCustomerId }).from(users).where(eq(users.id, memberId)).limit(1);
    if (!customer || customer !== member?.customer) return no(NOT_SAVED);
    const [removed] = await tx.select({ id: stripeEvents.id }).from(stripeEvents).where(eq(stripeEvents.id, removedKey(method))).limit(1);
    if (removed) return no(NOT_SAVED);
    const [added] = await tx
      .insert(paymentMethods)
      .values({ userId: memberId, stripePaymentMethodId: method, ...card, isDefault: false, createdAt: now() })
      .onConflictDoNothing({ target: [paymentMethods.userId, paymentMethods.stripePaymentMethodId] })
      .returning({ id: paymentMethods.id });
    // A card somebody just added is the card they want to pay with.
    if (added) await setDefault(tx, memberId, added.id);
    return { ok: true };
  });
}

type Tx = Parameters<Parameters<ReturnType<typeof db>["transaction"]>[0]>[0];
const setDefault = (tx: Tx, memberId: string, id: string) => tx.update(paymentMethods).set({ isDefault: sql`${paymentMethods.id} = ${id}` }).where(eq(paymentMethods.userId, memberId));

export async function makeDefaultCard(memberId: string, id: string): Promise<CardResult> {
  return db().transaction(async (tx) => {
    await lockMember(tx, memberId);
    if (!isUuid(id) || !(await cardIds(tx, memberId)).includes(id)) return no("We couldn't find that card.");
    await setDefault(tx, memberId, id);
    return { ok: true };
  });
}

/** A running plan needs a card, so the last one can only be replaced. */
export async function removeCard(memberId: string, id: string): Promise<CardResult> {
  const removed = await db().transaction(async (tx) => {
    await lockMember(tx, memberId);
    const ids = await cardIds(tx, memberId);
    if (!ids.includes(id)) return no("We couldn't find that card.");
    const plan = await readLiveSubscription(memberId, tx);
    if (ids.length === 1 && plan && !plan.cancelAtPeriodEnd) return no("Your plan is paid with this card. Add another card first, or cancel your plan.");
    const [card] = await tx.delete(paymentMethods).where(and(eq(paymentMethods.id, id), eq(paymentMethods.userId, memberId))).returning();
    await tx.insert(stripeEvents).values({ id: removedKey(card!.stripePaymentMethodId), type: "card.removed" }).onConflictDoNothing();
    const next = ids.find((other) => other !== id);
    if (card!.isDefault && next) await setDefault(tx, memberId, next);
    return { ok: true as const, method: card!.stripePaymentMethodId };
  });
  if (!removed.ok) return removed;
  if (stripeTestConfigured()) {
    // The card is gone from the account either way. Stripe keeps an unused copy when this call fails.
    await stripe().paymentMethods.detach(removed.method).catch(() => console.error("Stripe kept a removed card."));
  }
  return { ok: true };
}

async function cardIds(tx: Tx, memberId: string): Promise<string[]> {
  const rows = await tx.select({ id: paymentMethods.id }).from(paymentMethods).where(eq(paymentMethods.userId, memberId)).orderBy(desc(paymentMethods.createdAt));
  return rows.map((row) => row.id);
}
