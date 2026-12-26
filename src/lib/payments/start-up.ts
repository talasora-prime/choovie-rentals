import { stripeBrowserKey } from "@/lib/stripe";
import { paymentsState } from "./mode";

/** One line in the log when the server starts. Never a key. */
export function logPayments(): void {
  const { mode, problem } = paymentsState();
  if (problem) console.error(`PAYMENTS ARE OFF: ${problem}`);
  else if (mode === "preview") console.log("Payments: preview. They are recorded and no money moves.");
  else if (!stripeBrowserKey()) console.error("Payments: Stripe test mode, but nobody can add a card. NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY is not a test key.");
  else console.log("Payments: Stripe test mode.");
}
