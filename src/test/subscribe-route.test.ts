import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ member: null as { id: string; email: string } | null, create: vi.fn() }));

vi.mock("@/lib/account/member", () => ({ getSessionMember: async () => mocks.member }));
vi.mock("@/lib/stripe", () => ({
  stripeTestConfigured: () => true,
  stripe: () => ({ checkout: { sessions: { create: mocks.create } } }),
}));

import { POST } from "../app/api/subscribe/route";

beforeEach(() => {
  mocks.member = null;
  mocks.create.mockReset();
  process.env.STRIPE_PRICE_CINEMATIC_GOLD = "price_cinematic_test";
  process.env.STRIPE_COUPON_20OFF = "coupon_20off_test";
});

function request(body: Record<string, string>) {
  return new Request("http://localhost/api/subscribe", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("subscription checkout", () => {
  it("rejects an unknown plan slug", async () => {
    const response = await POST(request({ plan: "free" }));
    expect(response.status).toBe(400);
    expect(mocks.create).not.toHaveBeenCalled();
  });

  it("sends a logged-out member to login before checkout", async () => {
    const response = await POST(request({ plan: "cinematic-gold", discount: "20off" }));
    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toContain("/my-account?plan=cinematic-gold");
    expect(mocks.create).not.toHaveBeenCalled();
  });

  it("applies the 20off coupon to the selected Stripe price", async () => {
    mocks.member = { id: "member-1", email: "ada@example.com" };
    mocks.create.mockResolvedValue({ url: "https://checkout.stripe.test/session" });
    const response = await POST(request({ plan: "cinematic-gold", discount: "20off" }));
    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe("https://checkout.stripe.test/session");
    expect(mocks.create).toHaveBeenCalledWith(expect.objectContaining({
      mode: "subscription",
      line_items: [{ price: "price_cinematic_test", quantity: 1 }],
      discounts: [{ coupon: "coupon_20off_test" }],
    }));
  });
});
