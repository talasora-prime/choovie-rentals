import { describe, expect, it } from "vitest";
import { planBySlug } from "@/lib/plans";
import { orderStatus } from "@/lib/queue/status";
import type { BoxView, RentalState } from "@/lib/rentals/state";

const at = new Date("2027-02-10T18:00:00Z");
const subscription: NonNullable<RentalState["subscription"]> = {
  id: "s", status: "active", plan: planBySlug("cinematic-gold")!, periodStart: new Date("2027-01-14T18:00:00Z"), periodEnd: new Date("2027-02-14T18:00:00Z"), cancelAtPeriodEnd: false, countedFrom: null, gateway: "preview",
};
const box = (more: object = {}) => ({ id: "b", singleRequestedAt: null, returns: { pausesShipping: false, dueDay: null }, ...more }) as unknown as BoxView;
const state = (more: Partial<RentalState> = {}): RentalState => ({ subscription, ordersUsed: 0, ordersLeft: 2, boxesAllowed: 1, live: [], next: { ok: true, joinBoxId: null, slot: 1, discsPerOrder: 6 }, shippingPaused: false, ...more });
const waits = (code: "no_plan" | "plan_paused" | "month_used" | "boxes_out") => ({ next: { ok: false as const, code, message: "" } });
const second = { ok: true as const, joinBoxId: "b", slot: 2 as const, discsPerOrder: 6 };
const read = (more: Partial<RentalState>, unpaid: Parameters<typeof orderStatus>[1] = null) => {
  const { canOrder, notice } = orderStatus(state(more), unpaid, at);
  return [canOrder, notice?.title ?? null, notice?.action?.href ?? null];
};

describe("what the queue says about the next order", () => {
  it.each([
    ["nothing in the way", {}, [true, null, null]],
    ["order 1 waits in the box", { next: second, live: [box()] }, [true, "Waiting for order 2", null]],
    ["the member asked for a single order", { next: second, live: [box({ singleRequestedAt: at })] }, [true, "You asked us to ship order 1", null]],
    ["a box is late", { live: [box({ id: "late", returns: { pausesShipping: true, dueDay: "2027-02-01" } })] }, [true, "Shipping paused", "/my-account/orders"]],
    ["no plan", { subscription: null, ...waits("no_plan") }, [false, "No plan yet", "/subscribe"]],
    ["a cancelled plan whose month is over", { subscription: { ...subscription, cancelAtPeriodEnd: true, periodEnd: new Date("2027-02-09T18:00:00Z") } }, [false, "No plan yet", "/subscribe"]],
    ["a paused plan", waits("plan_paused"), [false, "Plan paused", "/my-account/subscriptions"]],
    ["all orders used", waits("month_used"), [false, "All orders used this month", null]],
    ["all orders used and the plan ends", { subscription: { ...subscription, cancelAtPeriodEnd: true }, ...waits("month_used") }, [false, "Plan ends February 14, 2027", null]],
    ["the boxes are still out", waits("boxes_out"), [false, "Next box opens later", null]],
  ])("%s", (_name, more, expected) => expect(read(more)).toEqual(expected));

  it("an unpaid month comes before everything else about orders", () => {
    const unpaid = { amountCents: 4999, planName: "Cinematic Gold", since: at };
    expect(read({ next: second, live: [box()] }, unpaid)).toEqual([false, "Your last monthly payment didn't go through", "/my-account/subscriptions"]);
  });
});
