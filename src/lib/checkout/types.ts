import type { CartLine } from "@/lib/cart/types";

export type PostalAddress = {
  fullName: string;
  email: string;
  line1: string;
  line2: string;
  city: string;
  region: string;
  postalCode: string;
  country: string;
  /** Billing phone is required at checkout. Delivery phone may be empty. */
  phone: string;
};

export type CheckoutPayment = {
  memberId: string;
  idempotencyKey: string;
  paymentIntentId: string;
  amountCents: number;
  billing: PostalAddress;
  delivery: PostalAddress;
  lines: CartLine[];
  /** Optional delivery note captured with the PaymentIntent. Not a coupon. */
  notes?: string;
  createdAt: string;
};

export type ShippingMethod = "ground" | "priority";

/** User-authorized Stripe test shipping amount. Not a production price agreement. */
export const PRIORITY_SHIPPING_CENTS = 499;

/** Inspected Priority label. The charged test amount is PRIORITY_SHIPPING_CENTS. */
export const PRIORITY_INSPECTED_LABEL = "+$4.99";

export const STRIPE_TEST_NOT_CONFIGURED =
  "Priority test checkout needs a Stripe test secret (sk_test_, rk_test_, or rkcs_test_) and NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY starting with pk_test_. The placeholder values are not enough.";

export const GROUND_SHIPPING = {
  id: "ground" as const,
  label: "USPS Ground Advantage",
  amountLabel: "$0.00",
  cents: 0 as const,
};

export const PRIORITY_SHIPPING = {
  id: "priority" as const,
  label: "USPS Priority Mail",
  amountLabel: PRIORITY_INSPECTED_LABEL,
};

export type RentalOrder = {
  kind: "rental";
  id: string;
  memberId: string;
  idempotencyKey: string;
  lines: CartLine[];
  shippingMethod: "ground" | "priority";
  shippingCents: number;
  totalCents: number;
  status: "placed";
  shipped: false;
  emailSent: false;
  stripePaymentIntentId?: string;
  billing: PostalAddress;
  delivery: PostalAddress;
  /** Optional delivery note. Stored with the billing snapshot so no new column is required. */
  notes?: string;
  createdAt: string;
};

export type PlaceOrderInput = {
  memberId: string;
  idempotencyKey: string;
  shippingMethod: string;
  billing: unknown;
  delivery: unknown;
  /** Required when creating an order. A replay of an existing order does not ask again. */
  termsAccepted?: boolean;
  notes?: unknown;
  /**
   * Discs to order. Required for a new checkout.
   * Omitted when replaying an order or confirming the payment snapshot.
   */
  lineIds?: unknown;
};

export type PlaceOrderResult =
  | { ok: true; order: RentalOrder; replayed: boolean }
  | {
      ok: false;
      code: "payment_required";
      error: string;
      paymentIntentId: string;
      clientSecret: string;
      idempotencyKey: string;
    }
  | { ok: false; code: string; error: string };
