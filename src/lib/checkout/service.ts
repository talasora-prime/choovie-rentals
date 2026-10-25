import { randomUUID } from "node:crypto";
import { getCart } from "@/lib/cart/service";
import type { RentalStore } from "@/lib/cart/store";
import { getRentalStore } from "@/lib/cart/store";
import { stripeTestConfigured } from "@/lib/stripe";
import {
  PRIORITY_SHIPPING_CENTS,
  STRIPE_TEST_NOT_CONFIGURED,
  type CheckoutPayment,
  type PlaceOrderInput,
  type PlaceOrderResult,
  type PostalAddress,
  type RentalOrder,
} from "./types";
import { parseLineIds, sameLineSet, selectMemberLines } from "./selection";

type IntentView = {
  id: string;
  amount: number;
  currency: string;
  status: string;
  clientSecret: string;
  declineCode?: string | null;
  metadata: { memberId?: string; idempotencyKey?: string; purpose?: string };
};

export type PriorityGateway = {
  create(input: { memberId: string; idempotencyKey: string; amountCents: number }): Promise<{ id: string; clientSecret: string }>;
  retrieve(id: string): Promise<IntentView>;
  cancel(id: string): Promise<{ status: string }>;
};

let testGateway: PriorityGateway | null = null;

export function setPriorityGatewayForTests(gateway: PriorityGateway | null): void {
  testGateway = gateway;
}

async function priorityGateway(): Promise<PriorityGateway | null> {
  if (testGateway) return testGateway;
  if (!stripeTestConfigured()) return null;
  const { stripe } = await import("@/lib/stripe");
  const client = stripe();
  return {
    async create(input) {
      const intent = await client.paymentIntents.create(
        {
          amount: input.amountCents,
          currency: "usd",
          allowed_payment_method_types: ["card"],
          metadata: { memberId: input.memberId, idempotencyKey: input.idempotencyKey, purpose: "priority-shipping" },
        },
        { idempotencyKey: `choovie-priority-${input.memberId}-${input.idempotencyKey}` },
      );
      return { id: intent.id, clientSecret: intent.client_secret ?? "" };
    },
    async retrieve(id) {
      const intent = await client.paymentIntents.retrieve(id);
      return {
        id: intent.id,
        amount: intent.amount,
        currency: intent.currency,
        status: intent.status,
        clientSecret: intent.client_secret ?? "",
        declineCode: intent.last_payment_error?.code ?? null,
        metadata: {
          memberId: intent.metadata.memberId,
          idempotencyKey: intent.metadata.idempotencyKey,
          purpose: intent.metadata.purpose,
        },
      };
    },
    async cancel(id) {
      const intent = await client.paymentIntents.cancel(id);
      return { status: intent.status };
    },
  };
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function fail(code: string, error: string): { ok: false; code: string; error: string } {
  return { ok: false, code, error };
}

function readAddress(
  value: unknown,
  label: string,
  phoneRequired: boolean,
): { ok: true; address: PostalAddress } | { ok: false; code: string; error: string } {
  if (!value || typeof value !== "object") return fail("address_invalid", `Enter a ${label.toLowerCase()} address.`);
  const source = value as Record<string, unknown>;
  const read = (key: keyof PostalAddress) => (typeof source[key] === "string" ? source[key].trim() : "");
  const firstName = typeof source.firstName === "string" ? source.firstName.trim() : "";
  const lastName = typeof source.lastName === "string" ? source.lastName.trim() : "";
  const split = "firstName" in source || "lastName" in source;
  const joined = [firstName, lastName].filter(Boolean).join(" ");
  const address: PostalAddress = {
    fullName: split ? joined : read("fullName"),
    email: read("email"),
    line1: read("line1"),
    line2: read("line2"),
    city: read("city"),
    region: read("region"),
    postalCode: read("postalCode"),
    country: read("country"),
    phone: read("phone"),
  };
  const noun = label.toLowerCase();
  if (split && (!firstName || !lastName)) return fail("address_invalid", `Enter a ${noun} first and last name.`);
  if (!address.fullName) return fail("address_invalid", `Enter a ${noun} full name.`);
  if (address.fullName.length > 120 || address.phone.length > 120) return fail("address_invalid", `Enter a shorter ${noun} name and phone.`);
  if (!address.email) return fail("address_invalid", `Enter a ${noun} email.`);
  if (!EMAIL.test(address.email)) return fail("address_invalid", `Enter a valid ${noun} email.`);
  if (!address.line1) return fail("address_invalid", `Enter a ${noun} address.`);
  if (!address.city) return fail("address_invalid", `Enter a ${noun} city.`);
  if (!address.region) return fail("address_invalid", `Enter a ${noun} state.`);
  if (!address.postalCode) return fail("address_invalid", `Enter a ${noun} ZIP code.`);
  if (!address.country) return fail("address_invalid", `Enter a ${noun} country.`);
  if (phoneRequired && !address.phone) return fail("address_invalid", `Enter a ${noun} phone.`);
  return { ok: true, address };
}

function readNotes(value: unknown): { ok: true; notes: string } | { ok: false; code: string; error: string } {
  if (value == null || value === "") return { ok: true, notes: "" };
  if (typeof value !== "string") return fail("notes_invalid", "Order notes must be text.");
  const notes = value.trim();
  if (notes.length > 500) return fail("notes_invalid", "Order notes must be 500 characters or fewer.");
  return { ok: true, notes };
}

function paymentRequired(payment: { paymentIntentId: string; idempotencyKey: string }, clientSecret: string): PlaceOrderResult {
  return {
    ok: false,
    code: "payment_required",
    error: "Confirm the test card to place priority shipping.",
    paymentIntentId: payment.paymentIntentId,
    clientSecret,
    idempotencyKey: payment.idempotencyKey,
  };
}

function replayMatches(order: RentalOrder, lineIds: unknown): PlaceOrderResult | null {
  if (lineIds === undefined) return { ok: true, order, replayed: true };
  const parsed = parseLineIds(lineIds);
  if (!parsed.ok) return parsed;
  if (!sameLineSet(order.lines, parsed.ids)) {
    return fail("selection_mismatch", "That checkout is for a different set of discs.");
  }
  return { ok: true, order, replayed: true };
}

async function openPriorityPayments(memberId: string, rental: RentalStore, gateway: PriorityGateway) {
  const open: { payment: CheckoutPayment; clientSecret: string }[] = [];
  for (const payment of await rental.listPayments(memberId)) {
    if (await rental.findOrderByPaymentIntent(memberId, payment.paymentIntentId)) continue;
    const intent = await gateway.retrieve(payment.paymentIntentId);
    if (intent.status === "succeeded") {
      await confirmPriorityPayment(
        {
          memberId,
          idempotencyKey: payment.idempotencyKey,
          paymentIntentId: payment.paymentIntentId,
          shippingMethod: "priority",
          billing: payment.billing,
          delivery: payment.delivery,
        },
        rental,
      );
      continue;
    }
    if (intent.status === "canceled" || !intent.clientSecret) continue;
    open.push({ payment, clientSecret: intent.clientSecret });
  }
  return open;
}

async function finishPlacedOrder(order: RentalOrder, rental: RentalStore): Promise<PlaceOrderResult> {
  const ids = order.lines.map((line) => line.id);
  const saved = await rental.commitPlacedOrder(order);
  if (saved) {
    if (saved.id !== order.id && !sameLineSet(saved.lines, ids)) {
      return fail("selection_mismatch", "That checkout is for a different set of discs.");
    }
    return { ok: true, order: saved, replayed: saved.id !== order.id };
  }
  const raced = await rental.findOrder(order.memberId, order.idempotencyKey);
  if (raced && sameLineSet(raced.lines, ids)) return { ok: true, order: raced, replayed: true };
  const taken = await rental.findOrderedLineIds(order.memberId, ids);
  if (taken.length > 0) return fail("selection_rejected", "Those discs were already ordered.");
  if (order.shippingMethod === "priority") {
    const stored = await rental.saveOrder(order);
    return { ok: true, order: stored, replayed: stored.id !== order.id };
  }
  return fail("selection_rejected", "Choose discs that are still in your cart.");
}

/**
 * Places a free ground rental order, or starts a 499-cent priority PaymentIntent.
 * A zero-amount PaymentIntent is not created. The same idempotency key replays one order.
 * A new order requires an explicit disc selection and never falls back to the whole cart.
 */
export async function placeOrder(input: PlaceOrderInput, store?: RentalStore): Promise<PlaceOrderResult> {
  if (typeof input.memberId !== "string" || input.memberId.trim() === "") {
    return fail("member_required", "A member id is required.");
  }
  const idempotencyKey = typeof input.idempotencyKey === "string" ? input.idempotencyKey.trim() : "";
  if (!idempotencyKey || idempotencyKey.length > 200) {
    return fail("idempotency_required", "An idempotency key is required.");
  }

  const rental = store ?? getRentalStore();
  const existing = await rental.findOrder(input.memberId, idempotencyKey);
  if (existing) {
    const replay = replayMatches(existing, input.lineIds);
    if (replay) return replay;
  }
  if (input.termsAccepted !== true) {
    return fail("terms_required", "Agree to the terms and conditions to place the order.");
  }
  const notes = readNotes(input.notes);
  if (!notes.ok) return notes;

  if (input.shippingMethod !== "ground" && input.shippingMethod !== "priority") {
    return fail("shipping_rejected", "Choose ground or priority shipping.");
  }

  const billing = readAddress(input.billing, "Billing", true);
  if (!billing.ok) return billing;
  const delivery = readAddress(input.delivery, "Delivery", false);
  if (!delivery.ok) return delivery;

  const parsed = parseLineIds(input.lineIds);
  if (!parsed.ok) return parsed;
  const cart = await getCart(input.memberId, rental);
  if (cart.lines.length === 0) return fail("cart_empty", "Your cart is currently empty");
  if (cart.lines.some((line) => line.priceCents !== 0)) {
    return fail("price_rejected", "A rental line price must be zero.");
  }
  const selected = selectMemberLines(cart.lines, parsed.ids);
  if (!selected.ok) return selected;

  if (input.shippingMethod === "priority") {
    return startPriorityPayment(input.memberId, idempotencyKey, billing.address, delivery.address, selected.lines, notes.notes, rental);
  }

  const pending = await rental.findPayment(input.memberId, idempotencyKey);
  if (pending) {
    if (!sameLineSet(pending.lines, parsed.ids)) {
      return fail("selection_mismatch", "That checkout is for a different set of discs. Start checkout again for this selection.");
    }
    const gateway = await priorityGateway();
    if (!gateway) return fail("stripe_test_not_configured", STRIPE_TEST_NOT_CONFIGURED);
    const intent = await gateway.retrieve(pending.paymentIntentId);
    if (intent.status === "succeeded") {
      return confirmPriorityPayment(
        { ...input, memberId: input.memberId, idempotencyKey, paymentIntentId: pending.paymentIntentId, shippingMethod: "priority" },
        rental,
      );
    }
    if (intent.status !== "canceled") await gateway.cancel(pending.paymentIntentId);
  }

  const order: RentalOrder = {
    kind: "rental",
    id: randomUUID(),
    memberId: input.memberId,
    idempotencyKey,
    lines: selected.lines,
    shippingMethod: "ground",
    shippingCents: 0,
    totalCents: 0,
    status: "placed",
    shipped: false,
    emailSent: false,
    billing: billing.address,
    delivery: delivery.address,
    notes: notes.notes || undefined,
    createdAt: new Date().toISOString(),
  };

  return finishPlacedOrder(order, rental);
}

async function startPriorityPayment(
  memberId: string,
  idempotencyKey: string,
  billingAddress: PostalAddress,
  deliveryAddress: PostalAddress,
  lines: RentalOrder["lines"],
  notes: string,
  rental: RentalStore,
): Promise<PlaceOrderResult> {
  const gateway = await priorityGateway();
  if (!gateway) return fail("stripe_test_not_configured", STRIPE_TEST_NOT_CONFIGURED);
  const selectedIds = lines.map((line) => line.id);
  const existingPayment = await rental.findPayment(memberId, idempotencyKey);
  if (existingPayment && !sameLineSet(existingPayment.lines, selectedIds)) {
    return fail("selection_mismatch", "That checkout is for a different set of discs. Start checkout again for this selection.");
  }
  if (existingPayment) {
    const intent = await gateway.retrieve(existingPayment.paymentIntentId);
    if (intent.status === "succeeded") {
      return confirmPriorityPayment(
        { memberId, idempotencyKey, paymentIntentId: existingPayment.paymentIntentId, shippingMethod: "priority", billing: billingAddress, delivery: deliveryAddress, termsAccepted: true },
        rental,
      );
    }
    if (intent.status !== "canceled" && intent.clientSecret) return paymentRequired(existingPayment, intent.clientSecret);
  }
  const open = await openPriorityPayments(memberId, rental, gateway);
  const exact = open.find((item) => sameLineSet(item.payment.lines, selectedIds));
  if (exact) return paymentRequired(exact.payment, exact.clientSecret);
  if (open.some((item) => item.payment.lines.some((line) => selectedIds.includes(line.id)))) {
    return fail("selection_pending", "Those discs are already in an open checkout. Finish that payment before choosing them again.");
  }
  const intent = await gateway.create({ memberId, idempotencyKey, amountCents: PRIORITY_SHIPPING_CENTS });
  const payment: CheckoutPayment = {
    memberId,
    idempotencyKey,
    paymentIntentId: intent.id,
    amountCents: PRIORITY_SHIPPING_CENTS,
    billing: billingAddress,
    delivery: deliveryAddress,
    lines: lines.map((line) => ({ ...line, priceCents: 0 })),
    notes: notes || undefined,
    createdAt: new Date().toISOString(),
  };
  const saved = await rental.savePayment(payment);
  if (!sameLineSet(saved.lines, selectedIds)) {
    return fail("selection_mismatch", "That checkout is for a different set of discs. Start checkout again for this selection.");
  }
  const secret = saved.paymentIntentId === intent.id ? intent.clientSecret : (await gateway.retrieve(saved.paymentIntentId)).clientSecret;
  return paymentRequired(saved, secret);
}

function paymentFailure(status: string, declineCode?: string | null): PlaceOrderResult {
  if (status === "canceled") return fail("payment_canceled", "The payment was canceled. Your cart and address are unchanged.");
  if (status === "processing" || status === "requires_confirmation") {
    return fail("payment_processing", "The payment is still processing. Your cart and address are unchanged.");
  }
  if (status === "requires_action") {
    return fail("payment_action_required", "The card needs authentication. Your cart and address are unchanged.");
  }
  if (declineCode) return fail("card_declined", "The card was declined. Your cart and address are unchanged.");
  return fail("payment_incomplete", "The card was not charged. Your cart and address are unchanged.");
}

/** Records a priority order only after Stripe says the PaymentIntent succeeded. */
export async function confirmPriorityPayment(
  input: PlaceOrderInput & { paymentIntentId: string },
  store?: RentalStore,
): Promise<PlaceOrderResult> {
  const rental = store ?? getRentalStore();
  if (input.idempotencyKey) {
    const existing = await rental.findOrder(input.memberId, input.idempotencyKey);
    if (existing) {
      const replay = replayMatches(existing, input.lineIds);
      if (replay) return replay;
    }
  }
  if (!input.paymentIntentId) return fail("payment_rejected", "The payment does not match this member's priority shipping.");
  const payment = await rental.findPaymentByIntent(input.paymentIntentId);
  if (!payment || payment.memberId !== input.memberId) {
    return fail("payment_rejected", "The payment does not match this member's priority shipping.");
  }
  if (input.idempotencyKey && input.idempotencyKey !== payment.idempotencyKey) {
    return fail("payment_rejected", "That payment belongs to a different checkout.");
  }
  if (input.lineIds !== undefined) {
    const parsed = parseLineIds(input.lineIds);
    if (!parsed.ok) return parsed;
    if (!sameLineSet(payment.lines, parsed.ids)) {
      return fail("selection_mismatch", "That payment is for a different set of discs.");
    }
  }
  const existing = await rental.findOrder(payment.memberId, payment.idempotencyKey);
  if (existing) return { ok: true, order: existing, replayed: true };
  const samePayment = await rental.findOrderByPaymentIntent(payment.memberId, payment.paymentIntentId);
  if (samePayment) return { ok: true, order: samePayment, replayed: true };
  const gateway = await priorityGateway();
  if (!gateway) return fail("stripe_test_not_configured", STRIPE_TEST_NOT_CONFIGURED);
  const intent = await gateway.retrieve(payment.paymentIntentId);
  const metadataMatches =
    intent.amount === PRIORITY_SHIPPING_CENTS &&
    intent.currency === "usd" &&
    (!intent.metadata.memberId || intent.metadata.memberId === payment.memberId) &&
    (!intent.metadata.idempotencyKey || intent.metadata.idempotencyKey === payment.idempotencyKey) &&
    (!intent.metadata.purpose || intent.metadata.purpose === "priority-shipping");
  if (!metadataMatches) return fail("payment_rejected", "The payment does not match this member's priority shipping.");
  if (intent.status !== "succeeded") return paymentFailure(intent.status, intent.declineCode);
  const nextBilling = readAddress(input.billing, "Billing", true);
  const nextDelivery = readAddress(input.delivery, "Delivery", false);
  const billingAddress = nextBilling.ok ? nextBilling.address : payment.billing;
  const deliveryAddress = nextDelivery.ok ? nextDelivery.address : payment.delivery;
  if (nextBilling.ok && nextDelivery.ok) {
    await rental.updatePaymentAddresses(payment.memberId, payment.idempotencyKey, billingAddress, deliveryAddress);
  }
  if (payment.lines.length === 0) return fail("cart_empty", "Your cart is currently empty");
  const order: RentalOrder = {
    kind: "rental",
    id: randomUUID(),
    memberId: payment.memberId,
    idempotencyKey: payment.idempotencyKey,
    lines: payment.lines.map((line) => ({ ...line, priceCents: 0 })),
    shippingMethod: "priority",
    shippingCents: PRIORITY_SHIPPING_CENTS,
    totalCents: PRIORITY_SHIPPING_CENTS,
    status: "placed",
    shipped: false,
    emailSent: false,
    stripePaymentIntentId: intent.id,
    billing: billingAddress,
    delivery: deliveryAddress,
    notes: payment.notes,
    createdAt: new Date().toISOString(),
  };
  return finishPlacedOrder(order, rental);
}

/** Places the stored order after Stripe reports the PaymentIntent succeeded, including from the webhook. */
export async function settlePriorityFromWebhook(paymentIntentId: string, store?: RentalStore): Promise<PlaceOrderResult> {
  const rental = store ?? getRentalStore();
  const payment = await rental.findPaymentByIntent(paymentIntentId);
  if (!payment) return fail("payment_rejected", "The payment does not match this member's priority shipping.");
  return confirmPriorityPayment(
    {
      memberId: payment.memberId,
      idempotencyKey: payment.idempotencyKey,
      paymentIntentId,
      shippingMethod: "priority",
      billing: payment.billing,
      delivery: payment.delivery,
    },
    rental,
  );
}

/** Reloads a card form for a PaymentIntent that has not become an order yet. */
export async function resumePriorityCheckout(
  memberId: string,
  store?: RentalStore,
  lineIds?: readonly string[],
): Promise<(CheckoutPayment & { clientSecret: string }) | null> {
  const rental = store ?? getRentalStore();
  const gateway = await priorityGateway();
  if (!gateway) return null;
  const open = await openPriorityPayments(memberId, rental, gateway);
  const match = lineIds ? open.filter((item) => sameLineSet(item.payment.lines, lineIds)) : open;
  if (match.length !== 1) return null;
  return { ...match[0].payment, clientSecret: match[0].clientSecret };
}
