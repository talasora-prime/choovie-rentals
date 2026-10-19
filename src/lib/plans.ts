// The three monthly plans, as listed on choovierentals.com/subscribe on 19 October 2026.
// Shipping is included both ways. The Stripe price for each plan comes from the environment.

export type Plan = {
  slug: "cinematic-gold" | "masterpiece" | "infinite";
  name: string;
  priceCents: number;
  firstMonthCents: number;
  discsPerMonth: number;
  atATime: number;
  ordersPerMonth: number;
  popular?: boolean;
  stripePriceEnv: string;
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
    stripePriceEnv: "STRIPE_PRICE_CINEMATIC_GOLD",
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
    stripePriceEnv: "STRIPE_PRICE_MASTERPIECE",
  },
  {
    slug: "infinite",
    name: "Infinite Cinema Pass",
    priceCents: 12099,
    firstMonthCents: 9679,
    discsPerMonth: 32,
    atATime: 8,
    ordersPerMonth: 4,
    stripePriceEnv: "STRIPE_PRICE_INFINITE",
  },
];

export const dollars = (cents: number) => `$${(cents / 100).toFixed(2)}`;
