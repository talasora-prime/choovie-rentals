import Stripe from "stripe";
import { paymentsState } from "@/lib/payments/mode";

const BROWSER_KEY = /^pk_test_\w{12,}$/;

let client: { key: string; stripe: Stripe } | null = null;

/** Stripe in test mode only. A live key is refused, so nobody can be charged for real. */
export function stripe(): Stripe {
  const { mode, problem } = paymentsState();
  if (mode !== "stripe") throw new Error(`Stripe is not connected. ${problem ?? "PAYMENTS_MODE is preview."}`);
  const key = process.env.STRIPE_SECRET_KEY!.trim();
  if (client?.key !== key) client = { key, stripe: new Stripe(key, { timeout: 20_000, maxNetworkRetries: 2 }) };
  return client.stripe;
}

/** The key the card form in the browser needs. Read when the page is asked for, so one build works with every key. */
export function stripeBrowserKey(): string | null {
  const key = process.env["NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY"]?.trim() ?? "";
  return BROWSER_KEY.test(key) ? key : null;
}

/** Payments go through Stripe, with a test key. Placeholders and live keys count as not connected. */
export function stripeTestConfigured(): boolean {
  return paymentsState().mode === "stripe";
}
