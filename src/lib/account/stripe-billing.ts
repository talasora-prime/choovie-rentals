import type Stripe from "stripe";
import { stripe, stripeTestConfigured } from "@/lib/stripe";
import type { MemberBilling } from "./subscription";

const STRIPE_NOT_CONFIGURED = "Stripe test mode is not configured. The external call did not run.";

function periodEnd(subscription: Stripe.Subscription): Date | null {
  const seconds = subscription.items.data[0]?.current_period_end;
  if (!seconds) return null;
  return new Date(seconds * 1000);
}

export function stripeNotConfiguredMessage(): string {
  return STRIPE_NOT_CONFIGURED;
}

/** Stripe test-mode calls for an existing subscription. Acquisition stays elsewhere. */
export function stripeBilling(): MemberBilling {
  return {
    configured: stripeTestConfigured(),
    async changePrice({ stripeSubscriptionId, priceId }) {
      const client = stripe();
      const current = await client.subscriptions.retrieve(stripeSubscriptionId);
      const item = current.items.data[0];
      if (!item) throw new Error("The Stripe subscription has no item.");
      const updated = await client.subscriptions.update(stripeSubscriptionId, {
        items: [{ id: item.id, price: priceId }],
        proration_behavior: "create_prorations",
        pause_collection: "",
      });
      return { currentPeriodEnd: periodEnd(updated) };
    },
    async pause(stripeSubscriptionId) {
      const updated = await stripe().subscriptions.update(stripeSubscriptionId, {
        pause_collection: { behavior: "void" },
      });
      return { currentPeriodEnd: periodEnd(updated) };
    },
    async cancel(stripeSubscriptionId) {
      const updated = await stripe().subscriptions.update(stripeSubscriptionId, {
        cancel_at_period_end: true,
      });
      return { currentPeriodEnd: periodEnd(updated) };
    },
  };
}
