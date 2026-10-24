export type QueueCode = "not_found" | "mismatch" | "bad_position" | "unknown_disc" | "limit";

export class QueueError extends Error {
  readonly code: QueueCode;

  constructor(code: QueueCode, message: string) {
    super(message);
    this.name = "QueueError";
    this.code = code;
  }
}

/** Append a disc. Adding one that is already queued leaves the order unchanged. */
export function addToEnd(order: readonly string[], id: string): string[] {
  if (order.includes(id)) return [...order];
  return [...order, id];
}

export function remove(order: readonly string[], id: string): string[] {
  if (!order.includes(id)) throw new QueueError("not_found", "That title is not in your queue.");
  return order.filter((item) => item !== id);
}

export function moveToTop(order: readonly string[], id: string): string[] {
  const index = order.indexOf(id);
  if (index < 0) throw new QueueError("not_found", "That title is not in your queue.");
  if (index === 0) return [...order];
  return [id, ...order.filter((item) => item !== id)];
}

/** Move one id to a zero-based index. The other discs keep their relative order. */
export function moveTo(order: readonly string[], id: string, toIndex: number): string[] {
  const from = order.indexOf(id);
  if (from < 0) throw new QueueError("not_found", "That title is not in your queue.");
  if (!Number.isInteger(toIndex) || toIndex < 0 || toIndex >= order.length) {
    throw new QueueError("bad_position", "That position is outside the queue.");
  }
  const next = [...order];
  const [item] = next.splice(from, 1);
  next.splice(toIndex, 0, item!);
  return next;
}

/** Replace the order only when the next list is the same discs. */
export function applyOrder(current: readonly string[], next: readonly string[]): string[] {
  if (next.length !== current.length || new Set(next).size !== next.length || next.some((id) => !current.includes(id))) {
    throw new QueueError("mismatch", "The queue order does not match the saved queue.");
  }
  return [...next];
}

export function toPositions(order: readonly string[]): { id: string; position: number }[] {
  return order.map((id, index) => ({ id, position: index + 1 }));
}

/** Split a priority list into shipment orders of `size` discs. */
export function groupIntoOrders<T>(items: readonly T[], size: number): T[][] {
  if (!Number.isInteger(size) || size < 1) throw new QueueError("bad_position", "An order must hold at least one disc.");
  const groups: T[][] = [];
  for (let index = 0; index < items.length; index += size) groups.push(items.slice(index, index + size));
  return groups;
}
