import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { stripe, stripeTestConfigured } from "@/lib/stripe";
import { confirmSavedCard, type CardSetupLoader, type SavedCardResult } from "./payment-methods";

const IDEMPOTENCY_KEY = /^[A-Za-z0-9_-]{8,255}$/;

export type CardSetupResult = { ok: true; clientSecret: string } | { ok: false; error: string; status: 400 | 503 };

/** One Stripe customer per member. No email is stored, so Stripe does not send receipts for this record. */
export async function ensureStripeCustomer(memberId: string): Promise<string> {
  const [member] = await db()
    .select({ id: users.id, name: users.name, username: users.username, stripeCustomerId: users.stripeCustomerId })
    .from(users)
    .where(eq(users.id, memberId))
    .limit(1);
  if (!member) throw new Error("Sign in to continue.");
  if (member.stripeCustomerId) return member.stripeCustomerId;

  const customer = await stripe().customers.create(
    {
      name: member.name?.trim() || member.username,
      metadata: { memberId },
    },
    { idempotencyKey: `choovie-customer-${memberId}` },
  );
  await db()
    .update(users)
    .set({ stripeCustomerId: customer.id })
    .where(and(eq(users.id, memberId), sql`${users.stripeCustomerId} is null`));
  const [fresh] = await db().select({ stripeCustomerId: users.stripeCustomerId }).from(users).where(eq(users.id, memberId)).limit(1);
  if (!fresh?.stripeCustomerId) throw new Error("The card setup did not start.");
  return fresh.stripeCustomerId;
}

type IntentCreator = (input: { customerId: string; memberId: string; idempotencyKey: string }) => Promise<{ clientSecret: string | null }>;

/**
 * Arguments for a card setup. There is no amount and no subscription.
 * Redirect-based methods stay off so confirmation remains on this page.
 */
export function setupIntentCreateParams(input: { customerId: string; memberId: string }) {
  return {
    customer: input.customerId,
    usage: "off_session" as const,
    automatic_payment_methods: { enabled: true, allow_redirects: "never" as const },
    metadata: { memberId: input.memberId },
  };
}

async function createSetupIntent(input: { customerId: string; memberId: string; idempotencyKey: string }) {
  const intent = await stripe().setupIntents.create(setupIntentCreateParams(input), { idempotencyKey: input.idempotencyKey });
  return { clientSecret: intent.client_secret };
}

/** Start a card setup. This does not charge the member or create a subscription. */
export async function beginCardSetup(
  memberId: string,
  idempotencyKey: string,
  createIntent: IntentCreator = createSetupIntent,
): Promise<CardSetupResult> {
  if (!stripeTestConfigured()) {
    return { ok: false, error: "Stripe test mode is not configured. The external call did not run.", status: 503 };
  }
  if (!IDEMPOTENCY_KEY.test(idempotencyKey)) {
    return { ok: false, error: "Retry the same card setup instead of starting another one.", status: 400 };
  }
  try {
    const customerId = await ensureStripeCustomer(memberId);
    const intent = await createIntent({ customerId, memberId, idempotencyKey });
    if (!intent.clientSecret) return { ok: false, error: "The card setup did not start.", status: 503 };
    return { ok: true, clientSecret: intent.clientSecret };
  } catch {
    return { ok: false, error: "The card setup did not start.", status: 503 };
  }
}

export async function loadStripeSetup(setupIntentId: string) {
  const intent = await stripe().setupIntents.retrieve(setupIntentId, { expand: ["payment_method"] });
  const paymentMethod = intent.payment_method;
  const card = paymentMethod && typeof paymentMethod === "object" ? paymentMethod.card : null;
  const customer = intent.customer;
  const customerId = typeof customer === "string" ? customer : customer?.id ?? null;
  const paymentMethodId = typeof paymentMethod === "string" ? paymentMethod : paymentMethod?.id ?? null;
  return {
    status: intent.status,
    customerId,
    paymentMethodId,
    brand: card?.brand ?? "",
    last4: card?.last4 ?? "",
    expMonth: card?.exp_month ?? 0,
    expYear: card?.exp_year ?? 0,
  };
}

export async function confirmMemberCard(memberId: string, setupIntentId: string, load: CardSetupLoader = loadStripeSetup): Promise<SavedCardResult> {
  if (!stripeTestConfigured()) {
    return { ok: false, error: "Stripe test mode is not configured. The external call did not run.", status: 503 };
  }
  return confirmSavedCard(memberId, setupIntentId, load);
}
