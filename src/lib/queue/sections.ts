// How a queue fills the next orders. Only discs that are on the shelf now go into an order; the others keep their place.
import type { DiscView } from "./disc-view";

export type QueueRow = { disc: DiscView; /** Zero-based place in the whole queue. */ place: number; /** Passed over by this order. */ skipped: boolean };
export type QueueSection = {
  /** The order's place in the box, or null for everything after it. */
  slot: 1 | 2 | null;
  size: number;
  rows: QueueRow[];
  /** Discs that would travel in this order. */
  ready: DiscView[];
};

/** Split the queue into the order being built, the order after it in the same box, and the rest. */
export function splitQueue(queue: readonly DiscView[], next: { slot: 1 | 2; size: number }): QueueSection[] {
  const slots: (1 | 2)[] = next.slot === 1 ? [1, 2] : [2];
  const orders: QueueSection[] = slots.map((slot) => ({ slot, size: next.size, rows: [], ready: [] }));
  const later: QueueSection = { slot: null, size: 0, rows: [], ready: [] };
  queue.forEach((disc, place) => {
    const section = orders.find((order) => order.ready.length < order.size) ?? later;
    const ready = disc.state === "ready";
    section.rows.push({ disc, place, skipped: !ready && section !== later });
    if (ready) section.ready.push(disc);
  });
  return [...orders, later];
}
