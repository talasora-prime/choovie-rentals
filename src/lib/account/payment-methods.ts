import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { paymentMethods, users } from "@/db/schema";
import { stripe, stripeTestConfigured } from "@/lib/stripe";

export type PaymentMethodRecord = {
  id: string;
  brand: string;
  last4: string;
  expMonth: number;
  expYear: number;
  isDefault: boolean;
};

const CARD_FIELDS = ["number", "pan", "cvc", "cvv", "cardNumber"] as const;
const SUMMARY_FIELDS = ["brand", "last4", "expMonth", "expYear", "stripePaymentMethodId"] as const;

export function rejectRawCard(body: unknown): string | null {
  if (!body || typeof body !== "object") return "Enter the payment method.";
  const record = body as Record<string, unknown>;
  if ("userId" in record || "memberId" in record) return "The member is taken from the session.";
  for (const field of CARD_FIELDS) {
    if (field in record) return "Card numbers are not accepted by this server.";
  }
  return null;
}

/** The browser may send a setup id only. Card brand and last4 are read from Stripe. */
export function rejectUntrustedCard(body: unknown): string | null {
  const rejected = rejectRawCard(body);
  if (rejected) return rejected;
  const record = body as Record<string, unknown>;
  for (const field of SUMMARY_FIELDS) {
    if (field in record) return "Card details are read from Stripe, not the browser.";
  }
  if (typeof record.setupIntentId !== "string" || !record.setupIntentId.startsWith("seti_")) {
    return "The card setup did not finish.";
  }
  return null;
}

export async function listPaymentMethods(memberId: string): Promise<PaymentMethodRecord[]> {
  return db()
    .select({
      id: paymentMethods.id,
      brand: paymentMethods.brand,
      last4: paymentMethods.last4,
      expMonth: paymentMethods.expMonth,
      expYear: paymentMethods.expYear,
      isDefault: paymentMethods.isDefault,
    })
    .from(paymentMethods)
    .where(eq(paymentMethods.userId, memberId));
}

/** Stores display data for a Stripe payment method. Callers must not pass a card number. */
export async function savePaymentMethod(
  memberId: string,
  input: { stripePaymentMethodId: string; brand: string; last4: string; expMonth: number; expYear: number; isDefault?: boolean },
): Promise<PaymentMethodRecord> {
  if (!/^pm_/.test(input.stripePaymentMethodId)) {
    throw new Error("A Stripe payment method id is required.");
  }
  if (!/^\d{4}$/.test(input.last4)) throw new Error("The last four digits are required.");
  if (stripeTestConfigured()) {
    const [member] = await db().select({ stripeCustomerId: users.stripeCustomerId }).from(users).where(eq(users.id, memberId)).limit(1);
    let customer: string | undefined;
    try {
      const method = await stripe().paymentMethods.retrieve(input.stripePaymentMethodId);
      customer = typeof method.customer === "string" ? method.customer : method.customer?.id;
    } catch {
      customer = undefined;
    }
    if (!member?.stripeCustomerId || customer !== member.stripeCustomerId) {
      throw new Error("That card is not on this customer's account.");
    }
  }
  const [row] = await db()
    .insert(paymentMethods)
    .values({
      userId: memberId,
      stripePaymentMethodId: input.stripePaymentMethodId,
      brand: input.brand,
      last4: input.last4,
      expMonth: input.expMonth,
      expYear: input.expYear,
      isDefault: input.isDefault ?? false,
    })
    .returning({
      id: paymentMethods.id,
      brand: paymentMethods.brand,
      last4: paymentMethods.last4,
      expMonth: paymentMethods.expMonth,
      expYear: paymentMethods.expYear,
      isDefault: paymentMethods.isDefault,
    });
  return row;
}

export type VerifiedCard = {
  status: string;
  customerId: string | null;
  paymentMethodId: string | null;
  brand: string;
  last4: string;
  expMonth: number;
  expYear: number;
};

export type CardSetupLoader = (setupIntentId: string) => Promise<VerifiedCard | null>;

export type SavedCardResult =
  | { ok: true; record: PaymentMethodRecord }
  | { ok: false; error: string; status: 400 | 403 | 409 | 503 };

function isUniqueViolation(error: unknown): boolean {
  const seen = new Set<unknown>();
  let current: unknown = error;
  while (current && typeof current === "object" && !seen.has(current)) {
    seen.add(current);
    if ("code" in current && (current as { code?: string }).code === "23505") return true;
    current = "cause" in current ? (current as { cause?: unknown }).cause : undefined;
  }
  return false;
}

/** Save the card Stripe confirmed for this member. A second submit returns the same row. */
export async function confirmSavedCard(memberId: string, setupIntentId: string, load: CardSetupLoader): Promise<SavedCardResult> {
  if (!setupIntentId.startsWith("seti_")) return { ok: false, error: "The card setup did not finish.", status: 400 };
  const [member] = await db().select({ stripeCustomerId: users.stripeCustomerId }).from(users).where(eq(users.id, memberId)).limit(1);
  if (!member?.stripeCustomerId) return { ok: false, error: "That card is not on this customer's account.", status: 403 };

  let verified: VerifiedCard | null;
  try {
    verified = await load(setupIntentId);
  } catch {
    return { ok: false, error: "The card setup could not be verified.", status: 503 };
  }
  if (!verified) return { ok: false, error: "The card setup could not be verified.", status: 503 };
  if (verified.status !== "succeeded") return { ok: false, error: "The card was not saved. No charge was made.", status: 409 };
  if (!verified.customerId || verified.customerId !== member.stripeCustomerId || !verified.paymentMethodId?.startsWith("pm_")) {
    return { ok: false, error: "That card is not on this customer's account.", status: 403 };
  }
  if (!verified.brand || !/^\d{4}$/.test(verified.last4)) {
    return { ok: false, error: "The card details could not be read from Stripe.", status: 503 };
  }

  const existing = await db()
    .select({
      id: paymentMethods.id,
      brand: paymentMethods.brand,
      last4: paymentMethods.last4,
      expMonth: paymentMethods.expMonth,
      expYear: paymentMethods.expYear,
      isDefault: paymentMethods.isDefault,
    })
    .from(paymentMethods)
    .where(and(eq(paymentMethods.userId, memberId), eq(paymentMethods.stripePaymentMethodId, verified.paymentMethodId)))
    .limit(1);
  if (existing[0]) return { ok: true, record: existing[0] };

  const [count] = await db().select({ id: paymentMethods.id }).from(paymentMethods).where(eq(paymentMethods.userId, memberId)).limit(1);
  try {
    const record = await savePaymentMethod(memberId, {
      stripePaymentMethodId: verified.paymentMethodId,
      brand: verified.brand,
      last4: verified.last4,
      expMonth: verified.expMonth,
      expYear: verified.expYear,
      isDefault: !count,
    });
    return { ok: true, record };
  } catch (error) {
    if (error instanceof Error && error.message === "That card is not on this customer's account.") {
      return { ok: false, error: error.message, status: 403 };
    }
    if (!isUniqueViolation(error)) throw error;
    const [row] = await db()
      .select({
        id: paymentMethods.id,
        brand: paymentMethods.brand,
        last4: paymentMethods.last4,
        expMonth: paymentMethods.expMonth,
        expYear: paymentMethods.expYear,
        isDefault: paymentMethods.isDefault,
      })
      .from(paymentMethods)
      .where(and(eq(paymentMethods.userId, memberId), eq(paymentMethods.stripePaymentMethodId, verified.paymentMethodId)))
      .limit(1);
    if (!row) throw error;
    return { ok: true, record: row };
  }
}
