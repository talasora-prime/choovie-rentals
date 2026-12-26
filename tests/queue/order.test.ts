import assert from "node:assert/strict";
import { test } from "node:test";
import type { DiscState, DiscView } from "../../src/lib/queue/discs";
import { insertAt, moveTo } from "../../src/lib/queue/order";
import { splitQueue } from "../../src/lib/queue/sections";

const list = ["a", "b", "c", "d"];

test("moving one disc keeps the others in order and never loses one", () => {
  assert.deepEqual(moveTo(list, 2, 0), ["c", "a", "b", "d"]);
  assert.deepEqual(moveTo(list, 0, 2), ["b", "c", "a", "d"]);
  assert.deepEqual(moveTo(list, 1, 99), ["a", "c", "d", "b"]);
  assert.deepEqual(moveTo(list, -1, 0), list);
  assert.deepEqual(insertAt(list, "x", 1), ["a", "x", "b", "c", "d"]);
  assert.deepEqual(insertAt(list, "x", -4)[0], "x");
});

const disc = (id: number, state: DiscState = "ready"): DiscView => ({
  discId: String(id), slug: `s${id}`, name: `Film ${id}`, discLabel: null, format: "DVD", posterKey: null, posterColor: null, state, releaseDay: null,
});
const names = (rows: { disc: DiscView }[]) => rows.map((row) => row.disc.discId).join("");

test("the queue fills order 1, then order 2, then the rest", () => {
  const [one, two, later] = splitQueue([1, 2, 3, 4, 5].map((id) => disc(id)), { slot: 1, size: 2 });
  assert.deepEqual([names(one!.rows), names(two!.rows), names(later!.rows)], ["12", "34", "5"]);
  assert.deepEqual([one!.slot, two!.slot, later!.slot], [1, 2, null]);
});

test("a disc that is out of stock is passed over and keeps its place", () => {
  const [one, two] = splitQueue([disc(1), disc(2, "out"), disc(3), disc(4, "soon"), disc(5)], { slot: 1, size: 2 });
  assert.equal(names(one!.rows), "123");
  assert.deepEqual(one!.ready.map((item) => item.discId), ["1", "3"]);
  assert.deepEqual(one!.rows.map((row) => row.skipped), [false, true, false]);
  assert.equal(names(two!.rows), "45");
  assert.equal(two!.ready.length, 1);
});

test("when order 1 is in the box, the queue fills order 2 only", () => {
  const sections = splitQueue([1, 2, 3].map((id) => disc(id)), { slot: 2, size: 2 });
  assert.deepEqual(sections.map((section) => section.slot), [2, null]);
});
