import assert from "node:assert/strict";
import { test } from "node:test";
import { planBySlug } from "../../src/lib/plans";
import { normalizeDiscCode, newDiscCode } from "../../src/lib/rentals/codes";
import { canMoveBox, decidePlacement, returnView, type PlacementInput } from "../../src/lib/rentals/rules";

const gold = planBySlug("cinematic-gold")!;
const infinite = planBySlug("infinite")!;
const box = (over = {}) => ({ id: "b1", status: "open" as const, ordersNeeded: 2, ordersPlaced: 1, discsPerOrder: 6, ...over });
const input = (over: Partial<PlacementInput> = {}): PlacementInput => ({ plan: gold, subscriptionStatus: "active", ordersThisMonth: 0, liveBoxes: [], ...over });

test("order 1 opens a box, order 2 joins it, order 3 waits", () => {
  assert.deepEqual(decidePlacement(input()), { ok: true, joinBoxId: null, slot: 1, discsPerOrder: 6 });
  assert.deepEqual(decidePlacement(input({ ordersThisMonth: 1, liveBoxes: [box()] })), { ok: true, joinBoxId: "b1", slot: 2, discsPerOrder: 6 });
  const third = decidePlacement(input({ ordersThisMonth: 2, liveBoxes: [box({ status: "ready", ordersPlaced: 2 })] }));
  assert.equal(third.ok === false && third.code, "month_used");
});

test("a new month does not open a box while the last one is still out", () => {
  for (const status of ["shipped", "delivered", "returning"] as const) {
    const answer = decidePlacement(input({ liveBoxes: [box({ status, ordersPlaced: 2 })] }));
    assert.equal(answer.ok === false && answer.code, "boxes_out", status);
  }
});

test("Infinite Cinema Pass fills two boxes, four orders at once, never five", () => {
  const full = box({ status: "ready", ordersPlaced: 2, discsPerOrder: 8 });
  assert.deepEqual(decidePlacement(input({ plan: infinite, ordersThisMonth: 2, liveBoxes: [full] })), { ok: true, joinBoxId: null, slot: 1, discsPerOrder: 8 });
  assert.equal(decidePlacement(input({ plan: infinite, ordersThisMonth: 4, liveBoxes: [full, { ...full, id: "b2" }] })).ok, false);
});

test("no plan and a paused plan cannot order", () => {
  const none = decidePlacement(input({ plan: null, subscriptionStatus: null }));
  const paused = decidePlacement(input({ subscriptionStatus: "paused" }));
  assert.equal(none.ok === false && none.code, "no_plan");
  assert.equal(paused.ok === false && paused.code, "plan_paused");
});

// Delivered 10 February 2027 at 11 p.m. in Milwaukee, which is already 11 February in UTC.
const facts = { shippedAt: new Date("2027-02-06T18:00:00Z"), deliveredAt: new Date("2027-02-11T05:00:00Z"), returnScannedAt: null, lastArrivalAt: null, closedAt: null };
const onDay = (day: number, over = {}) => returnView({ ...facts, ...over }, new Date(Date.parse("2027-02-10T18:00:00Z") + day * 86_400_000));

test("the return window counts Milwaukee days from delivery: 16, 21, 28, 60", () => {
  const stages = Object.fromEntries([0, 15, 16, 21, 22, 27, 28, 59, 60].map((day) => [day, onDay(day).stage]));
  assert.deepEqual(stages, { 0: "out", 15: "out", 16: "remind", 21: "remind", 22: "overdue", 27: "overdue", 28: "label_fee", 59: "label_fee", 60: "purchase" });
  assert.equal(onDay(0).dueDay, "2027-03-03");
  assert.equal(onDay(21).pausesShipping, false);
  assert.equal(onDay(22).pausesShipping, true);
  assert.equal(onDay(16).daysLeft, 5);
});

test("a USPS scan of the return ends the pause, and orders shipped in 2026 have no due date", () => {
  assert.equal(onDay(40, { returnScannedAt: new Date() }).pausesShipping, false);
  const old = onDay(90, { shippedAt: new Date("2027-01-01T05:59:00Z") }); // 31 December, 11:59 p.m. in Milwaukee
  assert.equal(old.hasWindow, false);
  assert.equal(old.stage, "none");
  assert.equal(old.dueDay, null);
});

test("discs missing from a return go through the same days, without the label fee, until a second package is scanned", () => {
  const first = new Date("2027-02-20T18:00:00Z");
  const partly = { returnScannedAt: first, lastArrivalAt: first };
  const stages = [15, 16, 21, 22, 28, 59, 60].map((day) => onDay(day, partly).stage);
  assert.deepEqual(stages, ["out", "remind", "remind", "overdue", "overdue", "overdue", "purchase"]);
  assert.deepEqual([onDay(21, partly).pausesShipping, onDay(22, partly).pausesShipping, onDay(22, partly).partlyBack], [false, true, true]);
  assert.equal(onDay(30, { ...partly, returnScannedAt: new Date(first.getTime() + 1) }).stage, "coming_back");
  assert.deepEqual([onDay(30, { ...partly, closedAt: first }).stage, onDay(30, { ...partly, closedAt: first }).partlyBack], ["done", false]);
});

test("a box cannot skip steps", () => {
  assert.ok(canMoveBox("ready", "packed"));
  assert.ok(!canMoveBox("open", "shipped"));
  assert.ok(!canMoveBox("closed", "open"));
});

test("disc codes survive typing and scanning", () => {
  const code = newDiscCode();
  assert.match(code, /^CH-[2-9A-HJKMNP-TV-Z]{5}$/);
  assert.equal(normalizeDiscCode(` ${code.toLowerCase().replace("-", " ")} `), code);
  assert.equal(normalizeDiscCode(code.slice(3)), code);
  assert.equal(normalizeDiscCode("CH-O0I1L"), null);
});
