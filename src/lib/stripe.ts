import Stripe from "stripe";

let client: Stripe | null = null;

/**
 * Stripe, in test mode only. This build takes demo payments: a live key is refused,
 * so nobody is charged before production is approved.
 */
export function stripe() {
  const key = process.env.STRIPE_SECRET_KEY ?? "";
  if (!key.startsWith("sk_test_")) {
    throw new Error("Demo payments only: set STRIPE_SECRET_KEY to a Stripe test key (sk_test_...).");
  }
  client ??= new Stripe(key);
  return client;
}
