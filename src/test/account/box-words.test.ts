import { describe, expect, it } from "vitest";
import { boxSteps, boxWords, discNote, nextStep, trayOrders } from "@/components/account/box-words";
import { box, daysAgo, disc, outFor, rentals, TODAY } from "./fixtures";

describe("the state of a box", () => {
  it("follows the return days of the shop: 16, 21, 28 and 60", () => {
    const label = (days: number) => boxWords(outFor(days)).label;
    expect([3, 15, 16, 21].map(label)).toEqual(["Return by March 28, 2027", "Return by March 16, 2027", "Return by March 15, 2027", "Return by March 10, 2027"]);
    expect([22, 27, 28, 59, 60].map(label)).toEqual(["Shipping paused", "Shipping paused", "Return overdue", "Return overdue", "Counted as purchased"]);
    expect(boxWords(outFor(21)).text).toContain("Today is the last day.");
    expect(boxWords(outFor(20)).text).toContain("1 day left.");
    expect(boxWords(outFor(28)).text).toContain("$7.00");
  });

  it("promises no date and no fee for a box from before the return rules", () => {
    const words = boxWords(outFor(75, { shippedAt: new Date("2026-12-20T18:00:00Z") }));
    expect(words).toEqual({ label: "With you", text: "This box follows the policy in effect when it shipped.", tone: "plain" });
  });

  it("stops every warning once USPS has the return", () => {
    expect(boxWords(outFor(40, { status: "returning", returnScannedAt: daysAgo(1) }))).toMatchObject({ label: "Coming back", tone: "good" });
  });

  it("names the discs that were missing from a return, and never says that USPS has them", () => {
    const partly = (days: number, missing: number) => {
      const view = outFor(days, { status: "returning", returnScannedAt: daysAgo(1), lastArrivalAt: daysAgo(1) });
      const discs = view.orders.flatMap((order) => order.discs);
      for (const one of discs.slice(missing)) Object.assign(one, { condition: "ok", checkedInAt: daysAgo(1) });
      return boxWords(view);
    };
    expect(partly(10, 1)).toMatchObject({ label: "1 disc still out", tone: "plain", text: expect.stringContaining("without Film 1-1. Return by March 21, 2027.") });
    expect(partly(18, 2)).toMatchObject({ label: "2 discs still out", tone: "warn", text: expect.stringContaining("without Film 1-1 and Film 1-2.") });
    expect(partly(30, 5).text).toContain("without Film 1-1, Film 1-2, Film 1-3 and 2 more. The return date was March 1, 2027. New boxes ship again when the rest is on its way back.");
    expect(partly(30, 5).text).not.toContain("$");
    expect(partly(61, 1)).toMatchObject({ tone: "bad", text: expect.stringContaining("We email you before any charge.") });
  });

  it("counts the discs that were bought in a finished box", () => {
    const finished = outFor(30, { status: "closed", closedAt: daysAgo(1) });
    expect(boxWords(finished).text).toBe("All discs are back. Thank you.");
    finished.orders[0]!.discs[0] = disc("lost", { condition: "purchased" });
    expect(boxWords(finished)).toMatchObject({ label: "Checked in", text: "1 disc counted as purchased. The others are back." });
  });

  it("does not say that all discs are back when one was lost", () => {
    const finished = outFor(30, { status: "closed", closedAt: daysAgo(1) });
    finished.orders[0]!.discs[0] = disc("lost", { condition: "lost" });
    expect(boxWords(finished)).toMatchObject({ label: "Checked in", text: "1 disc did not come back. The others are back." });
    finished.orders[0]!.discs[1] = disc("kept", { condition: "purchased" });
    expect(boxWords(finished).text).toBe("1 disc did not come back. 1 disc counted as purchased. The others are back.");
  });

  it("dates only the steps that really happened", () => {
    expect(boxSteps(box({ orders: 1 }))[0]).toEqual({ label: "1 of 2 orders in", day: null, state: "half" });
    const steps = boxSteps(outFor(3));
    expect(steps.map((step) => step.state)).toEqual(["done", "done", "now", "todo", "todo"]);
    expect(steps.slice(3).every((step) => step.day === null)).toBe(true);
  });

  it("names what happened to a single disc", () => {
    expect(discNote(disc("a"), true, false)).toBe("Damage reported");
    expect(discNote(disc("a", { condition: "purchased" }), true, true)).toBe("Counted as purchased");
    expect(discNote(disc("a", { checkedInAt: TODAY }), false, true)).toBeNull();
  });
});

describe("the one next step", () => {
  it("asks for discs first, then for the order", () => {
    expect(nextStep(rentals(), 4)).toMatchObject({ words: { label: "Order 1: 4 of 6 discs", text: "Add 2 more discs to place order 1." }, action: { label: "Add discs to your queue" } });
    expect(nextStep(rentals(), 14)).toMatchObject({ words: { label: "Order 1: 6 of 6 discs" }, action: { label: "Place order 1", href: "/movie-que" } });
    const waiting = box({ orders: 1 });
    expect(nextStep(rentals({ boxes: [waiting], used: 1 }), 5)).toMatchObject({ box: waiting, words: { text: expect.stringContaining("Add 1 more disc to place order 2.") } });
    expect(nextStep(rentals({ boxes: [waiting], used: 1 }), 6)).toMatchObject({ box: waiting, action: { label: "Place order 2" } });
  });

  it("puts the latest return before everything else", () => {
    const late = outFor(30, { id: "late" });
    const step = nextStep(rentals({ boxes: [box({ orders: 1 }), outFor(17, { id: "soon" }), late] }), 6);
    expect(step).toMatchObject({ box: late, action: null, returning: true });
  });

  it("never offers an order the shop would refuse", () => {
    expect(nextStep(rentals({ plan: null }), 9).action).toEqual({ label: "See plans", href: "/subscribe" });
    expect(nextStep(rentals({ status: "paused" }), 9).action).toEqual({ label: "Resume plan", href: "/my-account/subscriptions" });
    expect(nextStep(rentals({ used: 2 }), 9)).toMatchObject({ words: { text: "New orders open on March 26, 2027." }, action: { label: "Fill your queue" } });
  });
});

describe("the drawing of the box", () => {
  const queued = [Array.from({ length: 4 }, (_, index) => ({ key: `q${index}`, name: "Made", format: "Blu-Ray" as const, posterKey: null, posterColor: null }))];
  it("shows queued discs only in a box that is still open", () => {
    expect(trayOrders(box({ orders: 1 }), 6, queued).map((order) => [order.title, order.note, order.discs.length])).toEqual([["Order 1", "Placed", 6], ["Order 2", "4 of 6 from your queue", 4]]);
    expect(trayOrders(outFor(3), 6, queued).map((order) => order.note)).toEqual(["6 discs", "6 discs"]);
    expect(trayOrders(null, 6, queued)).toHaveLength(2);
  });
});
