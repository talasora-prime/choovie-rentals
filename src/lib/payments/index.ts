// Taking money. With Stripe test keys every debt is one PaymentIntent on the member's saved card. Without keys the
// built-in preview gateway records the payment and moves no money.
//
// The order of things is what keeps it safe. The payment is saved as "started" and committed before Stripe is asked.
// Then, in one transaction: the change the payment is for, the charge itself, and "succeeded". If anything breaks in
// between, the row says "started", and the next try with the same key first asks Stripe what happened.
import { and, eq } from "drizzle-orm";
import { db, type DbOrTx, type Tx } from "@/db";
import { payments } from "@/db/schema";
import { now } from "@/lib/clock";
import { lockMember } from "@/lib/rentals/lock";
import { stripeTestConfigured } from "@/lib/stripe";

export type GatewayName = "stripe" | "preview";
export type PaymentStatus = "started" | "succeeded" | "failed" | "refunded";

export type Charge = {
  memberId: string;
  purpose: "subscription" | "shipping" | "fee";
  amountCents: number;
  /** Shown to the member, such as "Replacement label for box 1042". */
  description: string;
  /** One key is one debt. It is paid at most once, however often it is tried. */
  idempotencyKey: string;
  /** Saved with the payment at Stripe, to finish the change when the member's browser went away. */
  details?: Record<string, string>;
};

export type Refused = {
  ok: false;
  /** Null when Stripe did not answer: the payment is still open, so try again with the same key. */
  paymentId: string | null;
  reason: "no_card" | "declined" | "confirm" | "no_answer" | "not_valid";
  error: string;
  /** The member's bank wants them to confirm. The browser does that with this secret, then sends the same request again. */
  clientSecret?: string;
};
export type ChargeResult = { ok: true; paymentId: string; replayed: boolean; reference: string | null } | Refused;
export type PaidResult<T> = { ok: true; paymentId: string; replayed: boolean; reference: string | null; /** Null on a replay. */ value: T | null } | Refused;

export type CardAnswer =
  | { state: "paid"; amountCents: number; details: Record<string, string> }
  | { state: "unpaid" | "cancelled" }
  | { state: "declined"; error: string }
  | { state: "confirm"; clientSecret: string };

/** What we need from a card company. The real one is in stripe-charge.ts, tests bring their own. */
export type CardGateway = {
  /** Prepare a payment without taking money. Null when the member has no card. */
  open(charge: Charge, cancelledReference: string | null): Promise<string | null>;
  read(reference: string): Promise<CardAnswer>;
  /** Charge the default card. `present`: the member is looking at the page and can confirm with their bank. */
  pay(reference: string, charge: Charge, options: { present: boolean; reader: DbOrTx }): Promise<CardAnswer>;
  cancel(reference: string): Promise<void>;
  refund(reference: string): Promise<void>;
};

export const NO_CARD = "There is no card on your account. Add one under Payment methods.";
export const NO_ANSWER = "The payment service didn't answer. Try again in a minute. You won't pay twice.";

export function gatewayName(): GatewayName {
  return stripeTestConfigured() ? "stripe" : "preview";
}

let testGateway: CardGateway | null = null;
export function setCardGateway(gateway: CardGateway | null): void {
  testGateway = gateway;
}

/** Tests only: a card that answers yes or no. */
export type StripeCharger = (charge: Charge) => Promise<{ ok: boolean; reference: string | null; error?: string }>;
export function setStripeCharger(charger: StripeCharger | null): void {
  testGateway = charger && {
    open: async (charge) => `pi_${charge.idempotencyKey}`,
    read: async () => ({ state: "unpaid" }),
    async pay(_reference, charge) {
      const answer = await charger(charge);
      return answer.ok ? { state: "paid", amountCents: charge.amountCents, details: {} } : { state: "declined", error: answer.error ?? "The payment failed." };
    },
    cancel: async () => {},
    refund: async () => {},
  };
}

export async function cardGateway(): Promise<CardGateway> {
  return testGateway ?? (await import("./stripe-charge")).stripeCards;
}

/** Charge the member's saved card: renewals and fees. Call it outside your own transaction. */
export async function chargeMember(charge: Charge): Promise<ChargeResult> {
  return payFor(charge, async () => null);
}

/** Thrown inside the transaction, so a refused payment also undoes the change it was for. */
class NotPaid extends Error {
  constructor(readonly answer: Exclude<CardAnswer, { state: "paid" }>) {
    super(answer.state);
  }
}
class NoAnswer extends Error {}

/**
 * Make a change that costs money: the change and its payment both happen, once, or neither does.
 * `change` runs under the member lock before the card is charged and may throw to refuse. `paid` tells it that the
 * money was already taken in an earlier try.
 */
export async function payFor<T>(charge: Charge, change: (tx: Tx, paid: boolean) => Promise<T>, options: { present?: boolean } = {}): Promise<PaidResult<T>> {
  if (!Number.isInteger(charge.amountCents) || charge.amountCents <= 0) return refuse(null, "not_valid", "The amount is not valid.");
  if (gatewayName() === "preview") return db().transaction((tx) => recordPreview(tx, charge, change));

  let opened: Opened;
  try {
    opened = await openPayment(charge);
  } catch (error) {
    if (error instanceof NoAnswer) return refuse(null, "no_answer", NO_ANSWER);
    throw error;
  }
  if (!opened.reference) return refuse(opened.id, "no_card", NO_CARD);
  const { id, reference } = opened;

  try {
    return await db().transaction(async (tx): Promise<PaidResult<T>> => {
      await lockMember(tx, charge.memberId);
      const [row] = await tx.select({ status: payments.status }).from(payments).where(eq(payments.id, id));
      if (row?.status === "succeeded") return { ok: true, paymentId: id, replayed: true, reference, value: null };
      const value = await change(tx, opened.paid);
      if (!opened.paid) {
        const answer = await ask((cards) => cards.pay(reference, charge, { present: options.present ?? false, reader: tx }));
        if (answer.state !== "paid") throw new NotPaid(answer);
        checkAmount(answer.amountCents, charge);
      }
      await tx.update(payments).set({ status: "succeeded" }).where(eq(payments.id, id));
      return { ok: true, paymentId: id, replayed: false, reference, value };
    });
  } catch (error) {
    if (error instanceof NoAnswer) return refuse(null, "no_answer", NO_ANSWER);
    if (!(error instanceof NotPaid)) throw error;
    if (error.answer.state === "confirm") return { ...refuse(id, "confirm", "Your bank wants you to confirm this payment."), clientSecret: error.answer.clientSecret };
    await markFailed(id);
    return refuse(id, "declined", error.answer.state === "declined" ? error.answer.error : "The payment didn't go through. Try again.");
  }
}

type Opened = { id: string; reference: string | null; paid: boolean };

/** Save the payment as started, and find out what became of an earlier try. */
async function openPayment(charge: Charge): Promise<Opened> {
  const { details: _details, ...values } = charge;
  await db()
    .insert(payments)
    .values({ ...values, gateway: "stripe", status: started, createdAt: now() })
    .onConflictDoNothing({ target: payments.idempotencyKey });
  const [row] = await db().select().from(payments).where(eq(payments.idempotencyKey, charge.idempotencyKey)).limit(1);
  if (!row || row.memberId !== charge.memberId || row.amountCents !== charge.amountCents) throw new Error(`Payment key ${charge.idempotencyKey} belongs to another payment.`);
  if (row.status === "succeeded") return { id: row.id, reference: row.reference, paid: true };
  if (row.status === "failed") await db().update(payments).set({ status: started }).where(and(eq(payments.id, row.id), eq(payments.status, "failed")));

  let reference = row.reference;
  let cancelled: string | null = null;
  if (reference) {
    const seen = await ask((cards) => cards.read(reference!));
    if (seen.state === "paid") {
      checkAmount(seen.amountCents, charge);
      return { id: row.id, reference, paid: true };
    }
    if (seen.state === "cancelled") cancelled = reference;
  }
  if (!reference || cancelled) {
    reference = await ask((cards) => cards.open(charge, cancelled));
    if (!reference) {
      await markFailed(row.id);
      return { id: row.id, reference: null, paid: false };
    }
    await db().update(payments).set({ reference }).where(eq(payments.id, row.id));
  }
  return { id: row.id, reference, paid: false };
}

async function recordPreview<T>(tx: Tx, charge: Charge, change: (tx: Tx, paid: boolean) => Promise<T>): Promise<PaidResult<T>> {
  await lockMember(tx, charge.memberId);
  const { details: _details, ...values } = charge;
  const [before] = await tx.select().from(payments).where(eq(payments.idempotencyKey, charge.idempotencyKey)).limit(1);
  if (before?.status === "succeeded") return { ok: true, paymentId: before.id, replayed: true, reference: before.reference, value: null };
  const value = await change(tx, false);
  const [row] = await tx
    .insert(payments)
    .values({ ...values, gateway: "preview", status: "succeeded", createdAt: now() })
    .onConflictDoUpdate({ target: payments.idempotencyKey, set: { status: "succeeded", gateway: "preview" } })
    .returning({ id: payments.id });
  return { ok: true, paymentId: row!.id, replayed: false, reference: null, value };
}

/** Any trouble that is not a clear answer about the card means: we don't know yet. */
export async function ask<T>(question: (cards: CardGateway) => Promise<T>): Promise<T> {
  try {
    return await question(await cardGateway());
  } catch (error) {
    console.error(`The payment service gave no clear answer: ${error instanceof Error ? error.name : "unknown error"}`);
    throw new NoAnswer();
  }
}

export async function markFailed(id: string): Promise<void> {
  await db().update(payments).set({ status: "failed" }).where(and(eq(payments.id, id), eq(payments.status, started)));
}

function checkAmount(paidCents: number, charge: Charge): void {
  if (paidCents !== charge.amountCents) throw new Error(`Payment ${charge.idempotencyKey} was paid with ${paidCents} cents instead of ${charge.amountCents}.`);
}

function refuse(paymentId: string | null, reason: Refused["reason"], error: string): Refused {
  return { ok: false, paymentId, reason, error };
}

/** The column is plain text. Its type learns the words "started" and "refunded" with Lane D's schema change. */
export const started = "started" as string as "failed";
export const refunded = "refunded" as string as "failed";
