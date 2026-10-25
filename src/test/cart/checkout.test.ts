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
  phone: "(608) 555-0192",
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
  phone: "",
};

async function readyStore() {
  const rental = new MemoryRentalStore();
  await addCartLine({ memberId: "member-a", slug: "paper-moons", format: "DVD" }, rental);
  await addCartLine({ memberId: "member-a", slug: "signal", format: "4K UHD" }, rental);
  return rental;
}

async function lineIds(rental: MemoryRentalStore, memberId = "member-a") {
  return (await rental.listLines(memberId)).map((line) => line.id);
}

describe("free ground checkout", () => {
  it("places one zero-total rental order and does not call Stripe", async () => {
    const rental = await readyStore();
    const placed = await placeOrder(
      { memberId: "member-a", idempotencyKey: "key-1", shippingMethod: "ground", billing, delivery, termsAccepted: true, lineIds: await lineIds(rental) },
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
    const input = { memberId: "member-a", idempotencyKey: "same-key", shippingMethod: "ground" as const, billing, delivery, termsAccepted: true, lineIds: await lineIds(rental) };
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
      { memberId: "member-a", idempotencyKey: "shared-key", shippingMethod: "ground", billing, delivery, termsAccepted: true, lineIds: await lineIds(rental) },
      rental,
    );
    expect(placed.ok).toBe(true);
    expect((await rental.listLines("member-b")).map((line) => line.slug)).toEqual(["glasshouse"]);
    const other = await placeOrder(
      { memberId: "member-b", idempotencyKey: "shared-key", shippingMethod: "ground", billing, delivery, termsAccepted: true, lineIds: await lineIds(rental, "member-b") },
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
        termsAccepted: true,
        billing: { ...billing, fullName: "  " },
        delivery,
        lineIds: await lineIds(rental),
      },
      rental,
    );
    expect(result).toMatchObject({ ok: false, code: "address_invalid" });
    expect(await rental.findOrder("member-a", "address-key")).toBeNull();
    expect(await rental.listLines("member-a")).toHaveLength(2);
  });

  it("refuses an empty cart", async () => {
    const omitted = await placeOrder(
      { memberId: "member-a", idempotencyKey: "empty", shippingMethod: "ground", billing, delivery, termsAccepted: true },
      new MemoryRentalStore(),
    );
    expect(omitted).toMatchObject({ ok: false, code: "selection_required" });
    const empty = await placeOrder(
      {
        memberId: "member-a",
        idempotencyKey: "empty-id",
        shippingMethod: "ground",
        billing,
        delivery,
        termsAccepted: true,
        lineIds: ["11111111-1111-4111-8111-111111111111"],
      },
      new MemoryRentalStore(),
    );
    expect(empty).toMatchObject({ ok: false, error: "Your cart is currently empty" });
  });

  it("requires terms, joins a split name, and keeps the phone and notes", async () => {
    const rental = await readyStore();
    const refused = await placeOrder(
      { memberId: "member-a", idempotencyKey: "terms-key", shippingMethod: "ground", billing, delivery },
      rental,
    );
    expect(refused).toMatchObject({ ok: false, code: "terms_required" });
    expect(await rental.findOrder("member-a", "terms-key")).toBeNull();

    const tooLong = await placeOrder(
      { memberId: "member-a", idempotencyKey: "notes-key", shippingMethod: "ground", billing, delivery, termsAccepted: true, notes: "x".repeat(501) },
      rental,
    );
    expect(tooLong).toMatchObject({ ok: false, code: "notes_invalid" });

    const placed = await placeOrder(
      {
        memberId: "member-a",
        idempotencyKey: "split-key",
        shippingMethod: "ground",
        termsAccepted: true,
        notes: "  Gate code 12  ",
        billing: { ...billing, fullName: "", firstName: "Ada", lastName: "Lovelace" },
        delivery,
        lineIds: await lineIds(rental),
      },
      rental,
    );
    expect(placed.ok).toBe(true);
    if (!placed.ok) return;
    expect(placed.order.billing.fullName).toBe("Ada Lovelace");
    expect(placed.order.billing.phone).toBe("(608) 555-0192");
    expect(placed.order.notes).toBe("Gate code 12");
    expect(placed.order.delivery.phone).toBe("");
    const replay = await placeOrder(
      { memberId: "member-a", idempotencyKey: "split-key", shippingMethod: "ground", billing, delivery },
      rental,
    );
    expect(replay.ok && replay.replayed && replay.order.notes).toBe("Gate code 12");
  });
});

describe("priority shipping", () => {
  it("stops before a charge when the test price is not agreed", async () => {
    const rental = await readyStore();
    const blocked = await placeOrder(
      { memberId: "member-a", idempotencyKey: "priority-key", shippingMethod: "priority", billing, delivery, termsAccepted: true, lineIds: await lineIds(rental) },
      rental,
    );
    expect(blocked).toEqual({ ok: false, code: "stripe_test_not_configured", error: STRIPE_TEST_NOT_CONFIGURED });
    expect(await rental.findOrder("member-a", "priority-key")).toBeNull();
    expect(await rental.listLines("member-a")).toHaveLength(2);
    expect(stripe).not.toHaveBeenCalled();

    const ground = await placeOrder(
      { memberId: "member-a", idempotencyKey: "priority-key", shippingMethod: "ground", billing, delivery, termsAccepted: true, lineIds: await lineIds(rental) },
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
      { memberId: "member-a", idempotencyKey: "pay-1", shippingMethod: "priority", billing, delivery, termsAccepted: true, lineIds: await lineIds(rental) },
      rental,
    );
    expect(started.ok).toBe(false);
    if (started.ok || !("paymentIntentId" in started)) return;
    const again = await placeOrder(
      { memberId: "member-a", idempotencyKey: "pay-1", shippingMethod: "priority", billing, delivery, termsAccepted: true, lineIds: await lineIds(rental) },
      rental,
    );
    expect(again).toMatchObject({ ok: false, code: "payment_required", paymentIntentId: "pi_test" });
    const declined = await confirmPriorityPayment(
      { memberId: "member-a", idempotencyKey: "pay-1", paymentIntentId: started.paymentIntentId, shippingMethod: "priority", billing, delivery, termsAccepted: true },
      rental,
    );
    expect(declined).toMatchObject({ ok: false, code: "card_declined" });
    status = "processing";
    declineCode = null;
    const processing = await confirmPriorityPayment(
      { memberId: "member-a", idempotencyKey: "pay-1", paymentIntentId: started.paymentIntentId, shippingMethod: "priority", billing, delivery, termsAccepted: true },
      rental,
    );
    expect(processing).toMatchObject({ ok: false, code: "payment_processing" });
    status = "canceled";
    const canceled = await confirmPriorityPayment(
      { memberId: "member-a", idempotencyKey: "pay-1", paymentIntentId: started.paymentIntentId, shippingMethod: "priority", billing, delivery, termsAccepted: true },
      rental,
    );
    expect(canceled).toMatchObject({ ok: false, code: "payment_canceled" });
    expect(await rental.listLines("member-a")).toHaveLength(2);
    await addCartLine({ memberId: "member-a", slug: "made", format: "Blu-Ray" }, rental);
    status = "succeeded";
    const paid = await confirmPriorityPayment(
      { memberId: "member-a", idempotencyKey: "pay-1", paymentIntentId: "pi_test", shippingMethod: "priority", billing, delivery, termsAccepted: true },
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
      { memberId: "member-a", idempotencyKey: "pay-2", paymentIntentId: "pi_test", shippingMethod: "priority", billing, delivery, termsAccepted: true },
      rental,
    );
    expect(otherKey).toMatchObject({ ok: false, code: "payment_rejected" });
    const replay = await confirmPriorityPayment(
      { memberId: "member-a", idempotencyKey: "pay-1", paymentIntentId: "pi_other", shippingMethod: "priority", billing, delivery, termsAccepted: true },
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
    await placeOrder(
      { memberId: "member-a", idempotencyKey: "hook-1", shippingMethod: "priority", billing, delivery, termsAccepted: true, notes: "Gate code 12", lineIds: await lineIds(rental) },
      rental,
    );
    const settled = await settlePriorityFromWebhook("pi_hook", rental);
    const repeat = await settlePriorityFromWebhook("pi_hook", rental);
    expect(settled.ok && repeat.ok && repeat.replayed).toBe(true);
    if (!settled.ok || !repeat.ok) return;
    expect(repeat.order.id).toBe(settled.order.id);
    expect(settled.order.notes).toBe("Gate code 12");
    expect(settled.order.billing.phone).toBe("(608) 555-0192");
    expect(await rental.findOrder("member-a", "hook-2")).toBeNull();
    setPriorityGatewayForTests(null);
  });
});

describe("selected discs", () => {
  it("orders one disc and keeps the other", async () => {
    const rental = await readyStore();
    const [first, second] = await lineIds(rental);
    const placed = await placeOrder(
      { memberId: "member-a", idempotencyKey: "subset", shippingMethod: "ground", billing, delivery, termsAccepted: true, lineIds: [second] },
      rental,
    );
    expect(placed.ok).toBe(true);
    if (!placed.ok) return;
    expect(placed.order.lines.map((line) => line.id)).toEqual([second]);
    expect(placed.order.totalCents).toBe(0);
    expect((await rental.listLines("member-a")).map((line) => line.id)).toEqual([first]);
  });

  it("rejects an empty, duplicate, foreign, or stale selection without ordering the cart", async () => {
    const rental = await readyStore();
    const [first] = await lineIds(rental);
    const none = await placeOrder(
      { memberId: "member-a", idempotencyKey: "none", shippingMethod: "ground", billing, delivery, termsAccepted: true, lineIds: [] },
      rental,
    );
    expect(none).toMatchObject({ ok: false, code: "selection_required" });
    const duplicate = await placeOrder(
      { memberId: "member-a", idempotencyKey: "dup", shippingMethod: "ground", billing, delivery, termsAccepted: true, lineIds: [first, first] },
      rental,
    );
    expect(duplicate).toMatchObject({ ok: false, code: "selection_invalid" });
    const foreign = await placeOrder(
      { memberId: "member-a", idempotencyKey: "foreign", shippingMethod: "ground", billing, delivery, termsAccepted: true, lineIds: ["22222222-2222-4222-8222-222222222222"] },
      rental,
    );
    expect(foreign).toMatchObject({ ok: false, code: "selection_rejected" });
    await rental.removeLine("member-a", first);
    const stale = await placeOrder(
      { memberId: "member-a", idempotencyKey: "stale", shippingMethod: "ground", billing, delivery, termsAccepted: true, lineIds: [first] },
      rental,
    );
    expect(stale).toMatchObject({ ok: false, code: "selection_rejected" });
    expect(await rental.findOrder("member-a", "none")).toBeNull();
    expect(await rental.listLines("member-a")).toHaveLength(1);
  });

  it("does not reuse a pending payment for a different subset", async () => {
    const rental = await readyStore();
    const [first, second] = await lineIds(rental);
    const created: string[] = [];
    setPriorityGatewayForTests({
      async create(input) {
        created.push(input.idempotencyKey);
        return { id: `pi_${input.idempotencyKey}`, clientSecret: "secret" };
      },
      async retrieve(id) {
        return { id, amount: PRIORITY_SHIPPING_CENTS, currency: "usd", status: "requires_payment_method", clientSecret: "secret", metadata: { memberId: "member-a", purpose: "priority-shipping" } };
      },
      async cancel() {
        return { status: "canceled" };
      },
    });
    const started = await placeOrder(
      { memberId: "member-a", idempotencyKey: "pay-a", shippingMethod: "priority", billing, delivery, termsAccepted: true, lineIds: [first] },
      rental,
    );
    expect(started).toMatchObject({ ok: false, code: "payment_required", idempotencyKey: "pay-a" });
    const changed = await placeOrder(
      { memberId: "member-a", idempotencyKey: "pay-a", shippingMethod: "priority", billing, delivery, termsAccepted: true, lineIds: [second] },
      rental,
    );
    expect(changed).toMatchObject({ ok: false, code: "selection_mismatch" });
    expect(created).toEqual(["pay-a"]);
    const overlap = await placeOrder(
      { memberId: "member-a", idempotencyKey: "pay-b", shippingMethod: "priority", billing, delivery, termsAccepted: true, lineIds: [first, second] },
      rental,
    );
    expect(overlap).toMatchObject({ ok: false, code: "selection_pending" });
    expect(created).toEqual(["pay-a"]);
    const same = await placeOrder(
      { memberId: "member-a", idempotencyKey: "pay-c", shippingMethod: "priority", billing, delivery, termsAccepted: true, lineIds: [first] },
      rental,
    );
    expect(same).toMatchObject({ ok: false, code: "payment_required", idempotencyKey: "pay-a", paymentIntentId: "pi_pay-a" });
    expect(await rental.listLines("member-a")).toHaveLength(2);
    setPriorityGatewayForTests(null);
  });

  it("confirms the payment snapshot after the live cart changes", async () => {
    const rental = await readyStore();
    const [first, second] = await lineIds(rental);
    setPriorityGatewayForTests({
      async create() {
        return { id: "pi_snap", clientSecret: "secret" };
      },
      async retrieve() {
        return { id: "pi_snap", amount: PRIORITY_SHIPPING_CENTS, currency: "usd", status: "succeeded", clientSecret: "secret", metadata: { memberId: "member-a", idempotencyKey: "snap", purpose: "priority-shipping" } };
      },
      async cancel() {
        return { status: "canceled" };
      },
    });
    await placeOrder(
      { memberId: "member-a", idempotencyKey: "snap", shippingMethod: "priority", billing, delivery, termsAccepted: true, lineIds: [first] },
      rental,
    );
    await rental.removeLine("member-a", first);
    await addCartLine({ memberId: "member-a", slug: "made", format: "Blu-Ray" }, rental);
    const mismatched = await confirmPriorityPayment(
      { memberId: "member-a", idempotencyKey: "snap", paymentIntentId: "pi_snap", shippingMethod: "priority", billing, delivery, termsAccepted: true, lineIds: [second] },
      rental,
    );
    expect(mismatched).toMatchObject({ ok: false, code: "selection_mismatch" });
    const paid = await confirmPriorityPayment(
      { memberId: "member-a", idempotencyKey: "snap", paymentIntentId: "pi_snap", shippingMethod: "priority", billing, delivery, termsAccepted: true },
      rental,
    );
    expect(paid.ok).toBe(true);
    if (!paid.ok) return;
    expect(paid.order.lines.map((line) => line.id)).toEqual([first]);
    expect((await rental.listLines("member-a")).map((line) => line.slug).sort()).toEqual(["made", "signal"]);
    setPriorityGatewayForTests(null);
  });

  it("lets two different subsets succeed and rejects a second order for the same disc", async () => {
    const rental = await readyStore();
    const [first, second] = await lineIds(rental);
    const [left, right] = await Promise.all([
      placeOrder({ memberId: "member-a", idempotencyKey: "left", shippingMethod: "ground", billing, delivery, termsAccepted: true, lineIds: [first] }, rental),
      placeOrder({ memberId: "member-a", idempotencyKey: "right", shippingMethod: "ground", billing, delivery, termsAccepted: true, lineIds: [second] }, rental),
    ]);
    expect(left.ok && right.ok).toBe(true);
    if (!left.ok || !right.ok) return;
    expect(left.order.id).not.toBe(right.order.id);
    expect(await rental.listLines("member-a")).toEqual([]);
    const again = await placeOrder(
      { memberId: "member-a", idempotencyKey: "again", shippingMethod: "ground", billing, delivery, termsAccepted: true, lineIds: [first] },
      rental,
    );
    expect(again).toMatchObject({ ok: false, code: "cart_empty" });
    expect(await rental.findOrderedLineIds("member-a", [first, second])).toEqual(expect.arrayContaining([first, second]));
  });
});
