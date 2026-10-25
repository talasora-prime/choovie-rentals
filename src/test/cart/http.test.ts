import { beforeEach, describe, expect, it } from "vitest";
import { DELETE, GET, POST } from "@/app/api/cart/route";
import { POST as place } from "@/app/api/checkout/route";
import { FIXTURE_MEMBER_ID, setCartMemberForTests } from "@/lib/cart/member";
import { addCartLine, getCart } from "@/lib/cart/service";
import { MemoryRentalStore, setRentalStoreForTests } from "@/lib/cart/store";
import { STRIPE_TEST_NOT_CONFIGURED } from "@/lib/checkout/types";

let rental: MemoryRentalStore;

beforeEach(() => {
  rental = new MemoryRentalStore();
  setRentalStoreForTests(rental);
  setCartMemberForTests(FIXTURE_MEMBER_ID);
});

function request(url: string, body: unknown, method = "POST") {
  return new Request(url, {
    method,
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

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
  ...billing,
  fullName: "Grace Hopper",
  line1: "2 Compiler Way",
  city: "Milwaukee",
};

describe("cart HTTP", () => {
  it("rejects a logged-out shopper and ignores a forged member id", async () => {
    setCartMemberForTests(null);
    expect((await GET()).status).toBe(401);
    expect((await POST(request("http://localhost/api/cart", { memberId: "member-other", slug: "paper-moons", format: "DVD" }))).status).toBe(401);
    setCartMemberForTests(FIXTURE_MEMBER_ID);
    const other = await addCartLine({ memberId: "member-other", slug: "paper-moons", format: "DVD" }, rental);
    const removed = await DELETE(request("http://localhost/api/cart", { lineId: other.id, memberId: "member-other" }, "DELETE"));
    expect(removed.status).toBe(404);
    expect((await getCart("member-other", rental)).count).toBe(1);
    expect((await getCart(FIXTURE_MEMBER_ID, rental)).count).toBe(0);
  });

  it("stores a canonical line for the fixture member and ignores a foreign member id", async () => {
    await addCartLine({ memberId: "member-other", slug: "paper-moons", format: "DVD" }, rental);
    const response = await POST(
      request("http://localhost/api/cart?memberId=member-other", {
        memberId: "member-other",
        slug: "signal",
        format: "Blu-Ray + Blu-Ray 3D",
        title: "Wrong title",
        priceCents: 0,
        unitPriceCents: 0,
      }),
    );
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.line).toMatchObject({
      memberId: FIXTURE_MEMBER_ID,
      slug: "signal",
      title: "Signal",
      format: "Blu-Ray + Blu-Ray 3D",
      priceCents: 0,
    });
    expect(body.count).toBe(1);
    expect(body.alreadyPresent).toBe(false);
    expect((await getCart("member-other", rental)).lines.map((line) => line.slug)).toEqual(["paper-moons"]);

    const listed = await GET();
    const cart = await listed.json();
    expect(cart.memberId).toBe(FIXTURE_MEMBER_ID);
    expect(cart.count).toBe(1);
    expect(cart.lines[0].format).toBe("Blu-Ray + Blu-Ray 3D");
  });

  it("rejects a non-zero price and a non-canonical format", async () => {
    const price = await POST(request("http://localhost/api/cart", { slug: "paper-moons", format: "DVD", unitPriceCents: 1 }));
    expect(price.status).toBe(400);
    expect(await price.json()).toMatchObject({ code: "price_rejected" });
    const namedPrice = await POST(request("http://localhost/api/cart", { slug: "paper-moons", format: "DVD", price: 0.01, amount: 0 }));
    expect(namedPrice.status).toBe(400);

    const format = await POST(request("http://localhost/api/cart", { slug: "made", format: "dvd" }));
    expect(format.status).toBe(400);
    expect(await format.json()).toMatchObject({ code: "format_rejected" });
    expect((await getCart(FIXTURE_MEMBER_ID, rental)).count).toBe(0);
  });

  it("does not duplicate a line and removes only that line", async () => {
    const created = await POST(request("http://localhost/api/cart", { slug: "made", format: "4K UHD" }));
    const first = await created.json();
    const duplicate = await POST(request("http://localhost/api/cart", { slug: "made", format: "4K UHD" }));
    const second = await duplicate.json();
    expect(first.alreadyPresent).toBe(false);
    expect(second.alreadyPresent).toBe(true);
    expect(second.line.id).toBe(first.line.id);
    expect(second.line).toMatchObject({ title: "Made", format: "4K UHD", priceCents: 0 });
    expect(second.count).toBe(1);

    const otherFormat = await POST(request("http://localhost/api/cart", { slug: "made", format: "Blu-Ray" }));
    const third = await otherFormat.json();
    expect(otherFormat.status).toBe(200);
    expect(third.alreadyPresent).toBe(false);
    expect(third.line.format).toBe("Blu-Ray");
    expect(third.line.id).not.toBe(first.line.id);
    expect(third.count).toBe(2);
    expect((await getCart(FIXTURE_MEMBER_ID, rental)).lines).toHaveLength(2);

    const removed = await DELETE(request("http://localhost/api/cart", { lineId: first.line.id }, "DELETE"));
    expect(removed.status).toBe(200);
    expect((await getCart(FIXTURE_MEMBER_ID, rental)).count).toBe(1);
  });

  it("reports alreadyPresent when two adds race for the same format", async () => {
    const [left, right] = await Promise.all([
      POST(request("http://localhost/api/cart", { slug: "paper-moons", format: "DVD" })),
      POST(request("http://localhost/api/cart", { slug: "paper-moons", format: "DVD" })),
    ]);
    expect(left.status).toBe(200);
    expect(right.status).toBe(200);
    const first = await left.json();
    const second = await right.json();
    expect(first.line.id).toBe(second.line.id);
    expect([first.alreadyPresent, second.alreadyPresent].sort()).toEqual([false, true]);
    expect(first.count === 1 || second.count === 1).toBe(true);
    expect((await getCart(FIXTURE_MEMBER_ID, rental)).count).toBe(1);
  });
});

describe("checkout HTTP", () => {
  it("places a free ground order once and blocks priority without a charge", async () => {
    await POST(request("http://localhost/api/cart", { slug: "paper-moons", format: "DVD" }));
    await POST(request("http://localhost/api/cart", { slug: "signal", format: "4K UHD" }));
    const ids = (await getCart(FIXTURE_MEMBER_ID, rental)).lines.map((line) => line.id);
    const priced = await place(
      request("http://localhost/api/checkout", {
        idempotencyKey: "priced-key",
        shippingMethod: "ground",
        billing,
        delivery,
        totalCents: 499,
        lineIds: ids,
      }),
    );
    expect(priced.status).toBe(400);
    expect(await priced.json()).toMatchObject({ code: "price_rejected" });
    expect(await rental.findOrder(FIXTURE_MEMBER_ID, "priced-key")).toBeNull();

    const blocked = await place(
      request("http://localhost/api/checkout", {
        idempotencyKey: "http-key",
        shippingMethod: "priority",
        billing,
        delivery,
        termsAccepted: true,
        totalCents: 0,
        lineIds: ids,
      }),
    );
    expect(blocked.status).toBe(422);
    expect(await blocked.json()).toEqual({ error: STRIPE_TEST_NOT_CONFIGURED, code: "stripe_test_not_configured" });
    expect((await getCart(FIXTURE_MEMBER_ID, rental)).count).toBe(2);

    const created = await place(
      request("http://localhost/api/checkout", {
        idempotencyKey: "http-key",
        shippingMethod: "ground",
        billing,
        delivery,
        termsAccepted: true,
        notes: "Gate code 12",
        lineIds: [ids[0]],
      }),
    );
    expect(created.status).toBe(201);
    const createdBody = await created.json();
    expect(createdBody.order.totalCents).toBe(0);
    expect(createdBody.order.shippingCents).toBe(0);
    expect(createdBody.order.shipped).toBe(false);
    expect(createdBody.order.emailSent).toBe(false);
    expect(createdBody.order.billing.fullName).toBe("Ada Lovelace");
    expect(createdBody.order.billing.phone).toBe("(608) 555-0192");
    expect(createdBody.order.notes).toBe("Gate code 12");
    expect(createdBody.order.delivery.fullName).toBe("Grace Hopper");
    expect(createdBody.replayed).toBe(false);

    const replay = await place(
      request("http://localhost/api/checkout", {
        idempotencyKey: "http-key",
        shippingMethod: "ground",
        billing,
        delivery,
      }),
    );
    expect(replay.status).toBe(200);
    const replayBody = await replay.json();
    expect(replayBody.replayed).toBe(true);
    expect(replayBody.order.id).toBe(createdBody.order.id);
    expect(createdBody.order.lines).toHaveLength(1);
    expect(createdBody.cartCount).toBe(1);
    expect((await getCart(FIXTURE_MEMBER_ID, rental)).lines.map((line) => line.id)).toEqual([ids[1]]);

    const missing = await place(
      request("http://localhost/api/checkout", {
        idempotencyKey: "missing-selection",
        shippingMethod: "ground",
        billing,
        delivery,
        termsAccepted: true,
      }),
    );
    expect(missing.status).toBe(400);
    expect(await missing.json()).toMatchObject({ code: "selection_required" });
  });
});
