// Taking money. Stripe test mode when its test keys are set, otherwise the built-in preview gateway, which moves no money.
import { eq } from "drizzle-orm";
import { db } from "@/db";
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
export type ChargeResult = { ok: true; paymentId: string; replayed: boolean } | { ok: false; paymentId: string | null; error: string };

export function gatewayName(): GatewayName {
  return stripeTestConfigured() ? "stripe" : "preview";
}

type StripeCharger = (charge: Charge) => Promise<{ ok: boolean; reference: string | null; error?: string }>;
let stripeCharger: StripeCharger | null = null;
/** src/lib/payments/stripe-charge.ts registers the off-session charge. Tests register a double. */
export function setStripeCharger(charger: StripeCharger | null): void {
  stripeCharger = charger;
}

/** Charge the member's saved payment method. Used for renewals and fees, never for a card typed right now. */
export async function chargeMember(charge: Charge): Promise<ChargeResult> {
  if (!Number.isInteger(charge.amountCents) || charge.amountCents <= 0) return { ok: false, paymentId: null, error: "The amount is not valid." };
  const [before] = await db().select().from(payments).where(eq(payments.idempotencyKey, charge.idempotencyKey)).limit(1);
  if (before) return before.status === "succeeded" ? { ok: true, paymentId: before.id, replayed: true } : { ok: false, paymentId: before.id, error: "This payment failed before." };
  const gateway = gatewayName();
  let outcome: { ok: boolean; reference: string | null; error?: string } = { ok: true, reference: null };
  if (gateway === "stripe") {
    outcome = stripeCharger ? await stripeCharger(charge) : { ok: false, reference: null, error: "Stripe charging is not ready." };
  }
  const [row] = await db()
    .insert(payments)
    .values({ ...charge, gateway, status: outcome.ok ? "succeeded" : "failed", reference: outcome.reference })
    .onConflictDoNothing({ target: payments.idempotencyKey })
    .returning({ id: payments.id });
  if (!row) return chargeMember(charge);
  return outcome.ok ? { ok: true, paymentId: row.id, replayed: false } : { ok: false, paymentId: row.id, error: outcome.error ?? "The payment failed." };
}
