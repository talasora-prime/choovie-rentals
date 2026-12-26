// The Stripe calls behind a plan. Tests stand in for this whole object, so no test reaches Stripe.
import type Stripe from "stripe";
import type { Plan } from "@/lib/plans";
import type { Discount } from "@/lib/payments/discounts";
import { firstMonthCents } from "@/lib/payments/discounts";
import { couponFor, priceFor } from "@/lib/payments/stripe-prices";
import { stripe } from "@/lib/stripe";
import { ensureStripeCustomer } from "./card-setup";

export type Period = { start: Date; end: Date };
export type SavedCard = { id: string; brand: string; last4: string; expMonth: number; expYear: number };

export type StripePlans = {
  /** The address of Stripe's own payment page. */
  startCheckout(input: { memberId: string; plan: Plan; discount: Discount | null; site: string }): Promise<string>;
  readCheckout(sessionId: string): Promise<Record<string, unknown>>;
  readPlan(subscriptionId: string): Promise<{ period: Period; card: SavedCard | null }>;
  /** Pay the full price now and start a new month. Throws when the card is declined, and then nothing changed. */
  startNewMonth(subscriptionId: string, plan: Plan): Promise<Period>;
  setPaused(subscriptionId: string, paused: boolean): Promise<void>;
  setCancelAtEnd(subscriptionId: string, cancel: boolean): Promise<void>;
  cancelNow(subscriptionId: string): Promise<void>;
};

let testPlans: StripePlans | null = null;
export function setStripePlansForTests(plans: StripePlans | null): void {
  testPlans = plans;
}
export const stripePlans = (): StripePlans => testPlans ?? realPlans;

function periodOf(subscription: Stripe.Subscription): Period {
  const item = subscription.items.data[0];
  if (!item) throw new Error("The Stripe subscription has no item.");
  return { start: new Date(item.current_period_start * 1000), end: new Date(item.current_period_end * 1000) };
}

const realPlans: StripePlans = {
  async startCheckout({ memberId, plan, discount, site }) {
    const client = stripe();
    const customer = await ensureStripeCustomer(memberId);
    const metadata = { memberId, plan: plan.slug, code: discount?.code ?? "", expectedCents: String(firstMonthCents(plan, discount)) };
    const session = await client.checkout.sessions.create({
      mode: "subscription",
      customer,
      line_items: [{ price: await priceFor(client, plan), quantity: 1 }],
      ...(discount ? { discounts: [{ coupon: await couponFor(client, plan, discount) }] } : {}),
      success_url: `${site}/my-account/subscriptions?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${site}/subscribe/start?plan=${plan.slug}${discount ? `&code=${encodeURIComponent(discount.code)}` : ""}`,
      metadata,
      subscription_data: { metadata: { memberId, plan: plan.slug } },
    });
    if (!session.url) throw new Error("Stripe gave no payment page.");
    return session.url;
  },
  async readCheckout(sessionId) {
    return (await stripe().checkout.sessions.retrieve(sessionId)) as unknown as Record<string, unknown>;
  },
  async readPlan(subscriptionId) {
    const subscription = await stripe().subscriptions.retrieve(subscriptionId, { expand: ["default_payment_method"] });
    const method = subscription.default_payment_method;
    const card = method && typeof method === "object" ? method.card : null;
    return {
      period: periodOf(subscription),
      card: card && typeof method === "object" ? { id: method!.id, brand: card.brand, last4: card.last4, expMonth: card.exp_month, expYear: card.exp_year } : null,
    };
  },
  async startNewMonth(subscriptionId, plan) {
    const client = stripe();
    const current = await client.subscriptions.retrieve(subscriptionId);
    const item = current.items.data[0];
    if (!item) throw new Error("The Stripe subscription has no item.");
    return periodOf(
      await client.subscriptions.update(subscriptionId, {
        items: [{ id: item.id, price: await priceFor(client, plan) }],
        billing_cycle_anchor: { type: "now" },
        proration_behavior: "none",
        payment_behavior: "error_if_incomplete",
        cancel_at_period_end: false,
        pause_collection: "",
      }),
    );
  },
  async setPaused(subscriptionId, paused) {
    await stripe().subscriptions.update(subscriptionId, { pause_collection: paused ? { behavior: "void" } : "" });
  },
  async setCancelAtEnd(subscriptionId, cancel) {
    await stripe().subscriptions.update(subscriptionId, { cancel_at_period_end: cancel });
  },
  async cancelNow(subscriptionId) {
    await stripe().subscriptions.cancel(subscriptionId);
  },
};
