// Taking money. With Stripe every debt is one PaymentIntent on the member's saved card. The preview gateway records the
// payment and moves no money. Which one, or none: see mode.ts.
//
// The order of things is what keeps it safe. The payment is saved as "started" and committed before Stripe is asked.
// Then, in one transaction: the change the payment is for, the charge itself, and "succeeded". If anything breaks in
// between, the row says "started", and the next try with the same key first asks Stripe what happened.
import { and, desc, eq, sql } from "drizzle-orm";
import { db, type DbOrTx, type Tx } from "@/db";
import { payments } from "@/db/schema";
import { now } from "@/lib/clock";
import { lockMember } from "@/lib/rentals/lock";
import { paymentsState, UNAVAILABLE, type PaymentsMode } from "./mode";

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
  /** Null when Stripe did not answer or payments are off: the payment is still open, so try again with the same key. */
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
  /** refunded: it was paid, and the money went back. It never pays for anything again. */
  | { state: "unpaid" | "cancelled" | "refunded" }
  | { state: "declined"; error: string }
  | { state: "confirm"; clientSecret: string };

/** A card as Stripe knows it. `customer`: who it belongs to there, null when nobody. */
export type StripeCard = { method: string; customer: string | null; brand: string; last4: string; expMonth: number; expYear: number };

/** What we need from a card company. The real one is in stripe-charge.ts, tests bring their own. */
export type CardGateway = {
  /**
   * Prepare a payment without taking money. `closed`: the last payment of this key, cancelled or refunded.
   * Null when the member has no card, unless they typed one: `newCard`.
   */
  open(charge: Charge, closed: string | null, newCard: boolean): Promise<string | null>;
  read(reference: string): Promise<CardAnswer>;
  /** Charge the card behind `token`, or else the default card. `present`: the member is looking at the page and can confirm with their bank. */
  pay(reference: string, charge: Charge, options: PayOptions & { reader: DbOrTx }): Promise<CardAnswer>;
  /** The card that was typed in for this payment, once it is paid. Null when it was paid with a saved card. */
  usedCard(reference: string): Promise<StripeCard | null>;
  cancel(reference: string): Promise<void>;
  /** Give back all of it, or `part`: `amountCents` on top of `before`, what went back earlier. The same question twice gives money back once. */
  refund(reference: string, part?: { amountCents: number; before: number }): Promise<void>;
  /** What went back so far, also when somebody did it in the Stripe Dashboard. */
  refunded(reference: string): Promise<number>;
};

/** `token`: a card the member just typed, from Stripe's form in the browser. It pays, and one confirmation at the bank is enough to keep it. */
export type PayOptions = { present: boolean; token: string | null };

export const NO_CARD = "There is no card on your account. Add one under Payment methods.";
export const NO_ANSWER = "The payment service didn't answer. Try again in a minute. You won't pay twice.";

/** "off": the settings are wrong, so nobody can pay. */
export function gatewayName(): PaymentsMode {
  return paymentsState().mode;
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
    usedCard: async () => null,
    cancel: async () => {},
    refund: async () => {},
    refunded: async () => 0,
  };
}

export async function cardGateway(): Promise<CardGateway> {
  if (gatewayName() === "off") throw new Error("Payments are off.");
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
/** Somebody else brought this payment to an end while we waited for the lock. */
class PaymentClosed extends Error {}
/** We don't know what happened. Nothing changed on our side, and the same key may be tried again. */
export class NoAnswer extends Error {}

/**
 * Make a change that costs money: the change and its payment both happen, once, or neither does.
 * `change` runs under the member lock before the card is charged and may throw to refuse. `paid` tells it that the
 * money was already taken in an earlier try.
 */
export async function payFor<T>(charge: Charge, change: (tx: Tx, paid: boolean) => Promise<T>, options: Partial<PayOptions> = {}): Promise<PaidResult<T>> {
  if (!Number.isInteger(charge.amountCents) || charge.amountCents <= 0) return refuse(null, "not_valid", "The amount is not valid.");
  const gateway = gatewayName();
  // Not a declined card: jobs try again another day, and nobody loses a plan over it.
  if (gateway === "off") return refuse(null, "no_answer", UNAVAILABLE);
  if (gateway === "preview") return db().transaction((tx) => recordPreview(tx, charge, change));

  // The daily job or another tab may close the payment while we wait for our turn. Then the next try opens a new one.
  for (let tries = 0; tries < 3; tries += 1) {
    try {
      return await payOnce(charge, change, { present: options.present ?? false, token: options.token ?? null });
    } catch (error) {
      if (error instanceof NoAnswer) break;
      if (!(error instanceof PaymentClosed)) throw error;
    }
  }
  return refuse(null, "no_answer", NO_ANSWER);
}

async function payOnce<T>(charge: Charge, change: (tx: Tx, paid: boolean) => Promise<T>, options: PayOptions): Promise<PaidResult<T>> {
  const { id, reference, paid } = await openPayment(charge, options.token !== null);
  if (!reference) return refuse(id, "no_card", NO_CARD);
  try {
    return await db().transaction(async (tx): Promise<PaidResult<T>> => {
      await lockMember(tx, charge.memberId);
      const [row] = await tx.select().from(payments).where(eq(payments.id, id)).for("update");
      if (row?.status === "succeeded") return { ok: true, paymentId: id, replayed: true, reference, value: null };
      if (row?.status !== "started" || row.reference !== reference) throw new PaymentClosed();
      const value = await change(tx, paid);
      if (!paid) {
        const answer = await ask((cards) => cards.pay(reference, charge, { ...options, reader: tx }));
        if (answer.state !== "paid") throw new NotPaid(answer);
        checkAmount(answer.amountCents, charge.amountCents, charge.idempotencyKey);
      }
      await tx.update(payments).set({ status: "succeeded" }).where(eq(payments.id, id));
      return { ok: true, paymentId: id, replayed: false, reference, value };
    });
  } catch (error) {
    if (!(error instanceof NotPaid)) throw error;
    if (error.answer.state === "confirm") return { ...refuse(id, "confirm", "Your bank wants you to confirm this payment."), clientSecret: error.answer.clientSecret };
    // Another tab may wait at the bank for this same payment, and its yes still takes the money. Then it stays open, so somebody finishes it.
    if ((await ask((cards) => cards.read(reference))).state !== "confirm") await markFailed(id);
    return refuse(id, "declined", error.answer.state === "declined" ? error.answer.error : "The payment didn't go through. Try again.");
  }
}

type Opened = { id: string; reference: string | null; paid: boolean };

/** Save the payment as started, and find out what became of an earlier try. */
async function openPayment(charge: Charge, newCard: boolean): Promise<Opened> {
  const { details: _details, ...values } = charge;
  await db()
    .insert(payments)
    .values({ ...values, gateway: "stripe", status: "started", createdAt: now() })
    .onConflictDoNothing({ target: payments.idempotencyKey });
  const [row] = await db().select().from(payments).where(eq(payments.idempotencyKey, charge.idempotencyKey)).limit(1);
  if (!row || row.memberId !== charge.memberId || row.amountCents !== charge.amountCents) throw new Error(`Payment key ${charge.idempotencyKey} belongs to another payment.`);
  if (row.status === "succeeded") return { id: row.id, reference: row.reference, paid: true };
  if (row.status === "failed") await db().update(payments).set({ status: "started" }).where(and(eq(payments.id, row.id), eq(payments.status, "failed")));

  let closed = row.reference ? null : await lastRefund(charge.idempotencyKey);
  if (row.reference) {
    const seen = await ask((cards) => cards.read(row.reference!));
    if (seen.state === "paid") {
      checkAmount(seen.amountCents, charge.amountCents, charge.idempotencyKey);
      return { id: row.id, reference: row.reference, paid: true };
    }
    if (seen.state !== "cancelled" && seen.state !== "refunded") return { id: row.id, reference: row.reference, paid: false };
    closed = row.reference;
  }
  const reference = await ask((cards) => cards.open(charge, closed, newCard));
  if (reference) await db().update(payments).set({ reference }).where(and(eq(payments.id, row.id), eq(payments.status, "started")));
  else await markFailed(row.id);
  return { id: row.id, reference, paid: false };
}

/** A refunded payment gives its key back under this name, so the refund stays in the member's records. */
export const refundedKey = (key: string, reference: string) => `${key}:refunded:${reference}`;

/** Stripe answers a repeated key with the first payment, so a new one must know the refunded one. */
async function lastRefund(key: string): Promise<string | null> {
  const [row] = await db()
    .select({ reference: payments.reference })
    .from(payments)
    .where(and(eq(payments.status, "refunded"), sql`starts_with(${payments.idempotencyKey}, ${refundedKey(key, "")})`))
    .orderBy(desc(payments.createdAt))
    .limit(1);
  return row?.reference ?? null;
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
  await db().update(payments).set({ status: "failed" }).where(and(eq(payments.id, id), eq(payments.status, "started")));
}

export function checkAmount(paidCents: number, owedCents: number, key: string): void {
  if (paidCents !== owedCents) throw new Error(`Payment ${key} was paid with ${paidCents} cents instead of ${owedCents}.`);
}

function refuse(paymentId: string | null, reason: Refused["reason"], error: string): Refused {
  return { ok: false, paymentId, reason, error };
}
