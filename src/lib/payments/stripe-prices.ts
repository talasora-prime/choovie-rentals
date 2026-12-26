// Stripe's copy of our plan prices. src/lib/plans.ts decides; Stripe objects are found by key or made on first use,
// so no Stripe ids are needed in the settings.
import type Stripe from "stripe";
import { planBySlug, type Plan, type PlanSlug } from "@/lib/plans";
import type { Discount } from "./discounts";
import { firstMonthCents } from "./discounts";

type PriceClient = Pick<Stripe, "prices" | "coupons">;

/** The price is part of the key: a new price in plans.ts gets a new Stripe price and never changes a running one. */
export const lookupKey = (plan: Pick<Plan, "slug" | "priceCents">) => `choovie_${plan.slug}_${plan.priceCents}`;

export function planOfLookupKey(key: string | null | undefined): Plan | null {
  const match = /^choovie_([a-z-]+)_(\d+)$/.exec(key ?? "");
  return planBySlug(match?.[1] as PlanSlug | undefined);
}

export async function priceFor(client: PriceClient, plan: Plan): Promise<string> {
  const key = lookupKey(plan);
  const found = (await client.prices.list({ lookup_keys: [key], active: true, limit: 1 })).data[0];
  if (found) {
    if (found.unit_amount !== plan.priceCents || found.currency !== "usd" || found.recurring?.interval !== "month") {
      throw new Error(`The Stripe price ${key} does not match src/lib/plans.ts.`);
    }
    return found.id;
  }
  const made = await client.prices.create(
    { currency: "usd", unit_amount: plan.priceCents, recurring: { interval: "month" }, lookup_key: key, product_data: { name: `Choovie Rentals: ${plan.name}` } },
    { idempotencyKey: `price-${key}` },
  );
  return made.id;
}

/** A coupon for exactly our own first-month price, so Stripe never rounds differently. */
export async function couponFor(client: PriceClient, plan: Plan, discount: Discount): Promise<string> {
  const off = plan.priceCents - firstMonthCents(plan, discount);
  const id = `choovie-${discount.code.toLowerCase().replace(/[^a-z0-9]/g, "-")}-${plan.slug}-${off}`;
  try {
    return (await client.coupons.retrieve(id)).id;
  } catch (error) {
    if ((error as { code?: string }).code !== "resource_missing") throw error;
    return (await client.coupons.create({ id, name: discount.code, amount_off: off, currency: "usd", duration: "once" }, { idempotencyKey: `coupon-${id}` })).id;
  }
}
