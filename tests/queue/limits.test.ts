import assert from "node:assert/strict";
import { test } from "node:test";
import { planBySlug } from "../../src/lib/plans";
import { limitsForPlan, shipmentGroups } from "../../src/lib/queue/limits";

test("plan limits cap the queue and group two orders into a batch", () => {
  const gold = planBySlug("cinematic-gold");
  const infinite = planBySlug("infinite");
  assert.ok(gold && infinite);
  assert.deepEqual(limitsForPlan(gold), { maxTitles: 12, discsPerOrder: 6, ordersPerMonth: 2, ordersPerBatch: 2 });
  assert.equal(limitsForPlan(infinite).maxTitles, 32);
  assert.equal(limitsForPlan(infinite).ordersPerMonth, 4);

  const titles = ["a", "b", "c", "d", "e", "f", "g", "h", "i", "j", "k", "l", "m"];
  const batches = shipmentGroups(titles, limitsForPlan(gold));
  assert.equal(batches.length, 2);
  assert.deepEqual(batches[0]?.orders.map((order) => order.titles.length), [6, 6]);
  assert.deepEqual(batches[1]?.orders.map((order) => order.order), [3]);
  assert.deepEqual(batches[1]?.orders[0]?.titles, ["m"]);
  assert.equal(shipmentGroups([], limitsForPlan(gold)).length, 0);
});
