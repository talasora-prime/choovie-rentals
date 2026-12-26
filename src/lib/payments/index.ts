// Taking money. Stripe test mode when its test keys are set, otherwise the built-in preview gateway, which moves no money.
import { eq } from "drizzle-orm";
import { db, type DbOrTx } from "@/db";
import { payments } from "@/db/schema";
import { stripeTestConfigured } from "@/lib/stripe";

export type GatewayName = "stripe" | "preview";
export type Charge = {
  memberId: string;
  purpose: "subscription" | "shipping" | "fee";
  amountCents: number;
  /** Shown to the member, such as "Replacement label for box 1042". */
  description: string;
  /** The same key never charges twice, also when a job or a click repeats. */
  idempotencyKey: string;
};
export type ChargeResult =
  | { ok: true; paymentId: string; replayed: boolean; reference: string | null }
  | { ok: false; paymentId: string | null; error: string };

/** What the gateway said. Throwing means "unknown": nothing is recorded and the same key may be tried again. */
export type StripeCharger = (charge: Charge, reader: DbOrTx) => Promise<{ ok: boolean; reference: string | null; error?: string }>;

export function gatewayName(): GatewayName {
  return stripeTestConfigured() ? "stripe" : "preview";
}

let testCharger: StripeCharger | null = null;
/** Tests only: stand in for Stripe. */
export function setStripeCharger(charger: StripeCharger | null): void {
  testCharger = charger;
}

async function chargeWithStripe(charge: Charge, reader: DbOrTx) {
  const charger = testCharger ?? (await import("./stripe-charge")).chargeSavedCard;
  return charger(charge, reader);
}

/**
 * Charge the member's saved payment method: renewals, fees, Priority Mail. Pass the open transaction when the payment
 * belongs to a change that may still be rolled back; Stripe's own key then keeps a second try from paying twice.
 */
export async function chargeMember(charge: Charge, database: DbOrTx = db()): Promise<ChargeResult> {
  if (!Number.isInteger(charge.amountCents) || charge.amountCents <= 0) return { ok: false, paymentId: null, error: "The amount is not valid." };
  const [before] = await database.select().from(payments).where(eq(payments.idempotencyKey, charge.idempotencyKey)).limit(1);
  if (before) {
    return before.status === "succeeded"
      ? { ok: true, paymentId: before.id, replayed: true, reference: before.reference }
      : { ok: false, paymentId: before.id, error: "This payment failed before." };
  }
  const gateway = gatewayName();
  let outcome: Awaited<ReturnType<StripeCharger>> = { ok: true, reference: null };
  if (gateway === "stripe") {
    try {
      outcome = await chargeWithStripe(charge, database);
    } catch (error) {
      console.error(`Charge ${charge.idempotencyKey} got no answer: ${error instanceof Error ? error.name : "unknown error"}`);
      return { ok: false, paymentId: null, error: "The payment service didn't answer. Try again in a minute." };
    }
  }
  const [row] = await database
    .insert(payments)
    .values({ ...charge, gateway, status: outcome.ok ? "succeeded" : "failed", reference: outcome.reference })
    .onConflictDoNothing({ target: payments.idempotencyKey })
    .returning({ id: payments.id });
  if (!row) return chargeMember(charge, database);
  return outcome.ok
    ? { ok: true, paymentId: row.id, replayed: false, reference: outcome.reference }
    : { ok: false, paymentId: row.id, error: outcome.error ?? "The payment failed." };
}
