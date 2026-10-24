import assert from "node:assert/strict";
import { test } from "node:test";
import { addToEnd, applyOrder, groupIntoOrders, moveTo, moveToTop, QueueError, remove, toPositions } from "../../src/lib/queue/order";

const order = ["a", "b", "c"];

test("addToEnd appends a new disc and ignores a duplicate", () => {
  assert.deepEqual(addToEnd(order, "d"), ["a", "b", "c", "d"]);
  assert.deepEqual(addToEnd(order, "b"), ["a", "b", "c"]);
});

test("remove drops one disc and rejects a missing id", () => {
  assert.deepEqual(remove(order, "b"), ["a", "c"]);
  assert.throws(() => remove(order, "z"), (error: unknown) => error instanceof QueueError && error.code === "not_found");
});

test("moveToTop and moveTo keep the other discs in order", () => {
  assert.deepEqual(moveToTop(order, "c"), ["c", "a", "b"]);
  assert.deepEqual(moveToTop(order, "a"), ["a", "b", "c"]);
  assert.deepEqual(moveTo(order, "a", 2), ["b", "c", "a"]);
  assert.deepEqual(moveTo(order, "c", 0), ["c", "a", "b"]);
  assert.throws(() => moveTo(order, "b", 3), (error: unknown) => error instanceof QueueError && error.code === "bad_position");
  assert.throws(() => moveTo(order, "z", 0), (error: unknown) => error instanceof QueueError && error.code === "not_found");
});

test("applyOrder accepts only the same discs and toPositions is 1-based", () => {
  assert.deepEqual(applyOrder(order, ["c", "a", "b"]), ["c", "a", "b"]);
  assert.throws(() => applyOrder(order, ["a", "b"]), (error: unknown) => error instanceof QueueError && error.code === "mismatch");
  assert.throws(() => applyOrder(order, ["a", "b", "b"]), (error: unknown) => error instanceof QueueError && error.code === "mismatch");
  assert.deepEqual(toPositions(["c", "a"]), [
    { id: "c", position: 1 },
    { id: "a", position: 2 },
  ]);
});

test("groupIntoOrders splits on the order size", () => {
  assert.deepEqual(groupIntoOrders([1, 2, 3, 4, 5], 2), [[1, 2], [3, 4], [5]]);
  assert.deepEqual(groupIntoOrders([], 6), []);
});
