import { loadStripe, type Stripe } from "@stripe/stripe-js";
import { readStripeKeyAction } from "@/lib/payments/card-actions";

export type Outcome = { ok: true } | { ok: false; error: string };

let loading: Promise<Stripe | null> | null = null;

/** Stripe's script, loaded once and only where it is needed. Null when payments are not connected. */
export function browserStripe(): Promise<Stripe | null> {
  loading ??= readStripeKeyAction()
    .then((key) => (key ? loadStripe(key, { developerTools: { assistant: { enabled: false } } }) : null))
    .catch((error: unknown) => {
      loading = null;
      throw error;
    });
  return loading;
}

const NO_ANSWER = { ok: false as const, error: "Your bank didn't confirm this payment. Try again, or use another card." };

/** For an answer with `reason: "confirm"`. Opens the bank's window. When it is ok, send the same request again. */
export async function confirmWithBank(clientSecret: string): Promise<Outcome> {
  const stripe = await browserStripe().catch(() => null);
  if (!stripe) return NO_ANSWER;
  const { error, paymentIntent } = await stripe.handleNextAction({ clientSecret });
  return !error && paymentIntent?.status === "succeeded" ? { ok: true } : NO_ANSWER;
}

type MaybeConfirm = { ok: true } | { ok: false; error: string; clientSecret?: string };

/**
 * Send a request that may cost money. When the bank asks, the member confirms and the request goes out once more.
 * A typed card goes along the first time only: Stripe takes its token once, and after the bank's yes it has paid.
 */
export async function payWithBank<T extends MaybeConfirm>(send: (token: string | null) => Promise<T>, token: string | null = null): Promise<T | { ok: false; error: string }> {
  const first = await send(token);
  if (first.ok || !first.clientSecret) return first;
  const confirmed = await confirmWithBank(first.clientSecret);
  return confirmed.ok ? send(null) : confirmed;
}
