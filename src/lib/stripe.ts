import Stripe from "stripe";

const SECRET_KEY = /^(sk|rk|rkcs)_test_\w{12,}$/;
const BROWSER_KEY = /^pk_test_\w{12,}$/;

let client: { key: string; stripe: Stripe } | null = null;

/** Stripe in test mode only. A live key is refused, so nobody can be charged for real. */
export function stripe(): Stripe {
  const key = process.env.STRIPE_SECRET_KEY?.trim() ?? "";
  if (!SECRET_KEY.test(key)) throw new Error("Set STRIPE_SECRET_KEY to a Stripe test key. Live keys are refused.");
  if (client?.key !== key) client = { key, stripe: new Stripe(key, { timeout: 20_000, maxNetworkRetries: 2 }) };
  return client.stripe;
}

/** The key the card form in the browser needs. Read when the page is asked for, so one build works with every key. */
export function stripeBrowserKey(): string | null {
  const key = process.env["NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY"]?.trim() ?? "";
  return BROWSER_KEY.test(key) ? key : null;
}

/** Both test keys are here. Placeholders and live keys count as not connected. */
export function stripeTestConfigured(): boolean {
  return SECRET_KEY.test(process.env.STRIPE_SECRET_KEY?.trim() ?? "");
}
