import { eq } from "drizzle-orm";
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

export function rejectRawCard(body: unknown): string | null {
  if (!body || typeof body !== "object") return "Enter the payment method.";
  const record = body as Record<string, unknown>;
  if ("userId" in record || "memberId" in record) return "The member is taken from the session.";
  for (const field of CARD_FIELDS) {
    if (field in record) return "Card numbers are not accepted by this server.";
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
