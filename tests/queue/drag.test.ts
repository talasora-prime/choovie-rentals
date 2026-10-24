import assert from "node:assert/strict";
import { test } from "node:test";
import { coveredQueueIndex, type DragBox } from "../../src/lib/queue/drag";

function box(top: number, height: number): DragBox {
  return { top, bottom: top + height, height };
}

/** Painted box of a title dragged down onto `slot` until it covers `fraction` of that slot. */
function draggedDown(slot: DragBox, height: number, fraction: number): DragBox {
  const top = slot.top - height + fraction * slot.height;
  return box(top, height);
}

test("the title below swaps once the dragged row covers three quarters of it", () => {
  const slots = [box(0, 180), box(192, 180)];
  assert.equal(coveredQueueIndex(slots, 0, draggedDown(slots[1]!, 180, 0.74)), 0);
  assert.equal(coveredQueueIndex(slots, 0, draggedDown(slots[1]!, 180, 0.75)), 1);
});

test("the last title swaps while the dragged row is parked on it inside the queue", () => {
  const slots = [box(0, 180), box(192, 180)];
  assert.equal(coveredQueueIndex(slots, 0, box(192, 180)), 1);
});

/** Painted box dragged up onto `slot` until it covers `fraction` of that slot. */
function draggedUp(slot: DragBox, height: number, fraction: number): DragBox {
  return box(slot.bottom - fraction * slot.height, height);
}

test("dragging up uses the same three-quarter coverage", () => {
  const slots = [box(0, 180), box(192, 180)];
  assert.equal(coveredQueueIndex(slots, 1, draggedUp(slots[0]!, 180, 0.74)), 1);
  assert.equal(coveredQueueIndex(slots, 1, draggedUp(slots[0]!, 180, 0.75)), 0);
});
