import Stripe from "stripe";

let client: Stripe | null = null;

/**
 * Stripe, in test mode only. This build takes demo payments: a live key is refused,
 * so nobody is charged before production is approved.
 */
const TEST_SECRET_PREFIXES = ["sk_test_", "rk_test_", "rkcs_test_"] as const;

function testSecretPrefix(key: string): string | null {
  if (key.includes("_live")) return null;
  return TEST_SECRET_PREFIXES.find((prefix) => key.startsWith(prefix)) ?? null;
}

export function stripe() {
  const key = process.env.STRIPE_SECRET_KEY ?? "";
  if (!testSecretPrefix(key)) {
    throw new Error("Demo payments only: set STRIPE_SECRET_KEY to a Stripe test key (sk_test_..., rk_test_..., or rkcs_test_...).");
  }
  client ??= new Stripe(key);
  return client;
}

/**
 * True only for a real test secret. Placeholders such as `sk_test_` pass the
 * prefix check in `stripe()` but are not long enough to call Stripe.
 * Claimable sandboxes return an rkcs_test_ key. Live keys are refused.
 */
export function stripeTestConfigured(): boolean {
  const key = process.env.STRIPE_SECRET_KEY ?? "";
  const prefix = testSecretPrefix(key);
  return Boolean(prefix && key.length >= prefix.length + 12);
}
