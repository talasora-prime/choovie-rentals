// How this site takes money. One setting decides. Anything wrong or unclear means "off": nobody pays, and nothing starts for free.
//   PAYMENTS_MODE=stripe    Stripe with a test key. Also when the setting is missing.
//   PAYMENTS_MODE=preview   Payments are recorded and no money moves. For workstations and CI, never beside a Stripe key in production.

export type PaymentsMode = "stripe" | "preview" | "off";

export const UNAVAILABLE = "Payments are not available right now. Nothing was charged. Try again later.";

const TEST_KEY = /^(sk|rk|rkcs)_test_\w{12,}$/;

/**
 * The publishable key as it is now. `next build` replaces `process.env.NEXT_PUBLIC_...`, also with brackets, by the value it
 * finds while building. A lookup by a name it can't see stays a lookup, so one build works with every key and with none.
 */
export function publishableKey(env: NodeJS.ProcessEnv = process.env): string {
  return env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY?.trim() ?? "";
}

/** `problem` is for the server log. It names settings and never shows a value. */
export function paymentsState(): { mode: PaymentsMode; problem: string | null } {
  const mode = process.env.PAYMENTS_MODE?.trim() || "stripe";
  const problem = mode === "stripe" ? keyProblem(process.env.STRIPE_SECRET_KEY?.trim() ?? "") : mode === "preview" ? previewProblem() : 'PAYMENTS_MODE must be "stripe" or "preview".';
  return problem ? { mode: "off", problem } : { mode: mode as PaymentsMode, problem: null };
}

function keyProblem(key: string): string | null {
  if (TEST_KEY.test(key)) return null;
  if (!key) return "STRIPE_SECRET_KEY is missing. Set a Stripe test key.";
  return key.includes("_live_") ? "STRIPE_SECRET_KEY is a live key. Only a Stripe test key is allowed." : "STRIPE_SECRET_KEY is not a complete Stripe test key.";
}

function previewProblem(): string | null {
  if (process.env.NODE_ENV !== "production") return null;
  const keys = {
    STRIPE_SECRET_KEY: process.env.STRIPE_SECRET_KEY,
    NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY: publishableKey(),
    STRIPE_WEBHOOK_SECRET: process.env.STRIPE_WEBHOOK_SECRET,
  };
  const found = Object.entries(keys).filter(([, value]) => value?.trim()).map(([name]) => name);
  return found.length > 0 ? `PAYMENTS_MODE=preview is not allowed in production beside ${found.join(", ")}.` : null;
}
