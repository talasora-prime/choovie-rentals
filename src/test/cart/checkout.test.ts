import { describe, expect, it, vi } from "vitest";
import { addCartLine } from "@/lib/cart/service";
import { MemoryRentalStore } from "@/lib/cart/store";
import { confirmPriorityPayment, placeOrder, setPriorityGatewayForTests, settlePriorityFromWebhook } from "@/lib/checkout/service";
import { PRIORITY_SHIPPING_CENTS, STRIPE_TEST_NOT_CONFIGURED } from "@/lib/checkout/types";

vi.mock("@/lib/stripe", () => ({
  stripe: vi.fn(() => {
    throw new Error("Stripe was called");
  }),
  stripeTestConfigured: () => false,
}));

import { stripe } from "@/lib/stripe";

const billing = {
  fullName: "Ada Lovelace",
  email: "ada@example.com",
  line1: "1 Analytical Engine",
  line2: "",
  city: "Milwaukee",
  region: "WI",
  postalCode: "53202",
  country: "United States",
};

const delivery = {
  fullName: "Grace Hopper",
  email: "grace@example.com",
  line1: "2 Compiler Way",
  line2: "Apt 4",
  city: "Milwaukee",
  region: "WI",
  postalCode: "53203",
  country: "United States",
};

async function readyStore() {
  const rental = new MemoryRentalStore();
  await addCartLine({ memberId: "member-a", slug: "paper-moons", format: "DVD" }, rental);
  await addCartLine({ memberId: "member-a", slug: "signal", format: "4K UHD" }, rental);
  return rental;
}

describe("free ground checkout", () => {
  it("places one zero-total rental order and does not call Stripe", async () => {
    const rental = await readyStore();
    const placed = await placeOrder(
      { memberId: "member-a", idempotencyKey: "key-1", shippingMethod: "ground", billing, delivery },
      rental,
    );
    expect(placed.ok).toBe(true);
    if (!placed.ok) return;
    expect(placed.replayed).toBe(false);
    expect(placed.order.kind).toBe("rental");
    expect(placed.order.totalCents).toBe(0);
    expect(placed.order.shippingCents).toBe(0);
    expect(placed.order.shippingMethod).toBe("ground");
    expect(placed.order.status).toBe("placed");
    expect(placed.order.shipped).toBe(false);
    expect(placed.order.emailSent).toBe(false);
    expect(placed.order.lines.map((line) => [line.title, line.format, line.priceCents])).toEqual([
      ["Paper Moons", "DVD", 0],
      ["Signal", "4K UHD", 0],
    ]);
    expect(placed.order.billing).toEqual(billing);
    expect(placed.order.delivery).toEqual(delivery);
    expect(await rental.listLines("member-a")).toEqual([]);
    expect(stripe).not.toHaveBeenCalled();
  });

  it("returns the same order for a retry and a double submit", async () => {
    const rental = await readyStore();
    const input = { memberId: "member-a", idempotencyKey: "same-key", shippingMethod: "ground" as const, billing, delivery };
    const [first, second] = await Promise.all([placeOrder(input, rental), placeOrder(input, rental)]);
    expect(first.ok && second.ok).toBe(true);
    if (!first.ok || !second.ok) return;
    expect(first.order.id).toBe(second.order.id);
    expect(second.replayed).toBe(true);
    const third = await placeOrder(input, rental);
    expect(third.ok && third.order.id).toBe(first.order.id);
  });

  it("keeps a second member's cart and order separate", async () => {
    const rental = await readyStore();
    await addCartLine({ memberId: "member-b", slug: "glasshouse", format: "DVD" }, rental);
    const placed = await placeOrder(
      { memberId: "member-a", idempotencyKey: "shared-key", shippingMethod: "ground", billing, delivery },
      rental,
    );
    expect(placed.ok).toBe(true);
    expect((await rental.listLines("member-b")).map((line) => line.slug)).toEqual(["glasshouse"]);
    const other = await placeOrder(
      { memberId: "member-b", idempotencyKey: "shared-key", shippingMethod: "ground", billing, delivery },
      rental,
    );
    expect(other.ok).toBe(true);
    if (!placed.ok || !other.ok) return;
    expect(other.order.id).not.toBe(placed.order.id);
    expect((await rental.findOrder("member-b", "shared-key"))?.id).toBe(other.order.id);
    expect((await rental.findOrder("member-a", "shared-key"))?.lines).toHaveLength(2);
  });

  it("does not create an order when the address is incomplete", async () => {
    const rental = await readyStore();
    const result = await placeOrder(
      {
        memberId: "member-a",
        idempotencyKey: "address-key",
        shippingMethod: "ground",
        billing: { ...billing, fullName: "  " },
        delivery,
      },
      rental,
    );
    expect(result).toMatchObject({ ok: false, code: "address_invalid" });
    expect(await rental.findOrder("member-a", "address-key")).toBeNull();
    expect(await rental.listLines("member-a")).toHaveLength(2);
  });

  it("refuses an empty cart", async () => {
    const result = await placeOrder(
      { memberId: "member-a", idempotencyKey: "empty", shippingMethod: "ground", billing, delivery },
      new MemoryRentalStore(),
    );
    expect(result).toMatchObject({ ok: false, error: "Your cart is currently empty" });
  });
});

describe("priority shipping", () => {
  it("stops before a charge when the test price is not agreed", async () => {
    const rental = await readyStore();
    const blocked = await placeOrder(
      { memberId: "member-a", idempotencyKey: "priority-key", shippingMethod: "priority", billing, delivery },
      rental,
    );
    expect(blocked).toEqual({ ok: false, code: "stripe_test_not_configured", error: STRIPE_TEST_NOT_CONFIGURED });
    expect(await rental.findOrder("member-a", "priority-key")).toBeNull();
    expect(await rental.listLines("member-a")).toHaveLength(2);
    expect(stripe).not.toHaveBeenCalled();

    const ground = await placeOrder(
      { memberId: "member-a", idempotencyKey: "priority-key", shippingMethod: "ground", billing, delivery },
      rental,
    );
    expect(ground.ok).toBe(true);
    if (!ground.ok) return;
    expect(ground.order.totalCents).toBe(0);
    expect(ground.order.shippingMethod).toBe("ground");
  });

  it("records one 499-cent order only after the test payment succeeds", async () => {
    const rental = await readyStore();
    let status = "requires_payment_method";
    let declineCode: string | null = "card_declined";
    setPriorityGatewayForTests({
      async create() {
        return { id: "pi_test", clientSecret: "secret" };
      },
      async retrieve() {
        return { id: "pi_test", amount: PRIORITY_SHIPPING_CENTS, currency: "usd", status, clientSecret: "secret", declineCode, metadata: { memberId: "member-a", idempotencyKey: "pay-1", purpose: "priority-shipping" } };
      },
      async cancel() {
        status = "canceled";
        return { status };
      },
    });
    const started = await placeOrder(
      { memberId: "member-a", idempotencyKey: "pay-1", shippingMethod: "priority", billing, delivery },
      rental,
    );
    expect(started.ok).toBe(false);
    if (started.ok || !("paymentIntentId" in started)) return;
    const again = await placeOrder(
      { memberId: "member-a", idempotencyKey: "pay-1", shippingMethod: "priority", billing, delivery },
      rental,
    );
    expect(again).toMatchObject({ ok: false, code: "payment_required", paymentIntentId: "pi_test" });
    const declined = await confirmPriorityPayment(
      { memberId: "member-a", idempotencyKey: "pay-1", paymentIntentId: started.paymentIntentId, shippingMethod: "priority", billing, delivery },
      rental,
    );
    expect(declined).toMatchObject({ ok: false, code: "card_declined" });
    status = "processing";
    declineCode = null;
    const processing = await confirmPriorityPayment(
      { memberId: "member-a", idempotencyKey: "pay-1", paymentIntentId: started.paymentIntentId, shippingMethod: "priority", billing, delivery },
      rental,
    );
    expect(processing).toMatchObject({ ok: false, code: "payment_processing" });
    status = "canceled";
    const canceled = await confirmPriorityPayment(
      { memberId: "member-a", idempotencyKey: "pay-1", paymentIntentId: started.paymentIntentId, shippingMethod: "priority", billing, delivery },
      rental,
    );
    expect(canceled).toMatchObject({ ok: false, code: "payment_canceled" });
    expect(await rental.listLines("member-a")).toHaveLength(2);
    await addCartLine({ memberId: "member-a", slug: "made", format: "Blu-Ray" }, rental);
    status = "succeeded";
    const paid = await confirmPriorityPayment(
      { memberId: "member-a", idempotencyKey: "pay-1", paymentIntentId: "pi_test", shippingMethod: "priority", billing, delivery },
      rental,
    );
    expect(paid.ok).toBe(true);
    if (!paid.ok) return;
    expect(paid.order.totalCents).toBe(PRIORITY_SHIPPING_CENTS);
    expect(paid.order.shippingCents).toBe(PRIORITY_SHIPPING_CENTS);
    expect(paid.order.shipped).toBe(false);
    expect(paid.order.emailSent).toBe(false);
    expect(paid.order.lines).toHaveLength(2);
    expect((await rental.listLines("member-a")).map((line) => line.slug)).toEqual(["made"]);
    const otherKey = await confirmPriorityPayment(
      { memberId: "member-a", idempotencyKey: "pay-2", paymentIntentId: "pi_test", shippingMethod: "priority", billing, delivery },
      rental,
    );
    expect(otherKey).toMatchObject({ ok: false, code: "payment_rejected" });
    const replay = await confirmPriorityPayment(
      { memberId: "member-a", idempotencyKey: "pay-1", paymentIntentId: "pi_other", shippingMethod: "priority", billing, delivery },
      rental,
    );
    expect(replay.ok && replay.replayed).toBe(true);
    if (!replay.ok) return;
    expect(replay.order.id).toBe(paid.order.id);
    setPriorityGatewayForTests(null);
  });

  it("lets the webhook place the stored order once when the browser never confirms", async () => {
    const rental = await readyStore();
    setPriorityGatewayForTests({
      async create() {
        return { id: "pi_hook", clientSecret: "secret" };
      },
      async retrieve() {
        return { id: "pi_hook", amount: PRIORITY_SHIPPING_CENTS, currency: "usd", status: "succeeded", clientSecret: "secret", metadata: { memberId: "member-a", purpose: "priority-shipping" } };
      },
      async cancel() {
        return { status: "canceled" };
      },
    });
    await placeOrder({ memberId: "member-a", idempotencyKey: "hook-1", shippingMethod: "priority", billing, delivery }, rental);
    const settled = await settlePriorityFromWebhook("pi_hook", rental);
    const repeat = await settlePriorityFromWebhook("pi_hook", rental);
    expect(settled.ok && repeat.ok && repeat.replayed).toBe(true);
    if (!settled.ok || !repeat.ok) return;
    expect(repeat.order.id).toBe(settled.order.id);
    expect(await rental.findOrder("member-a", "hook-2")).toBeNull();
    setPriorityGatewayForTests(null);
  });
});
