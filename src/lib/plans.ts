// The three monthly plans of docs/WORKFLOW.md. Shipping is included both ways. Stripe prices are looked up or created
// from these numbers (src/lib/payments/stripe-prices.ts), so this file is the only place that knows a price.

export type Plan = {
  slug: "cinematic-gold" | "masterpiece" | "infinite";
  name: string;
  priceCents: number;
  /** With the code 20OFF, for the first month. */
  firstMonthCents: number;
  discsPerMonth: number;
  atATime: number;
  ordersPerMonth: number;
  popular?: boolean;
};

export const plans: Plan[] = [
  {
    slug: "cinematic-gold",
    name: "Cinematic Gold",
    priceCents: 4999,
    firstMonthCents: 3999,
    discsPerMonth: 12,
    atATime: 6,
    ordersPerMonth: 2,
  },
  {
    slug: "masterpiece",
    name: "The Masterpiece Collection",
    priceCents: 6299,
    firstMonthCents: 5039,
    discsPerMonth: 16,
    atATime: 8,
    ordersPerMonth: 2,
    popular: true,
  },
  {
    slug: "infinite",
    name: "Infinite Cinema Pass",
    priceCents: 12099,
    firstMonthCents: 9679,
    discsPerMonth: 32,
    atATime: 8,
    ordersPerMonth: 4,
  },
];

export const dollars = (cents: number) => `$${(cents / 100).toFixed(2)}`;

export type PlanSlug = Plan["slug"];

const slugs = new Set<string>(plans.map((plan) => plan.slug));

/** True when the value is one of the three plan slugs in this contract. */
export function isPlanSlug(value: unknown): value is PlanSlug {
  return typeof value === "string" && slugs.has(value);
}

/** The plan contract for a slug, or null when the browser sent something else. */
export function planBySlug(value: unknown): Plan | null {
  if (!isPlanSlug(value)) return null;
  return plans.find((plan) => plan.slug === value) ?? null;
}
