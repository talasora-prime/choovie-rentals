// Places one order in the member's box. Everything here runs inside the caller's transaction, under the member lock:
// either the whole order exists afterwards, with a reserved copy for every disc, or nothing changed.
import { randomUUID } from "node:crypto";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import type { Tx } from "@/db";
import { boxes, cartLines, discCopies, queueItems, rentalOrderLines, rentalOrders, users } from "@/db/schema";
import { readUnpaidMonth } from "@/lib/account/renewal";
import { FORMAT_LABEL } from "@/lib/catalog/types";
import { PRIORITY_SHIPPING_CENTS, type PostalAddress } from "@/lib/checkout/types";
import { now } from "@/lib/clock";
import { queueEmail } from "@/lib/outbox";
import { discName, readDiscs, type DiscView } from "@/lib/queue/discs";
import { lockMember } from "./lock";
import { ORDERS_PER_BOX, type Placement } from "./rules";
import { readRentalState } from "./state";

export type PlacementCode =
  | Extract<Placement, { ok: false }>["code"]
  | "payment_due"
  | "no_discs"
  | "order_not_full"
  | "too_many_discs"
  | "same_disc_twice"
  | "not_available"
  | "out_of_stock"
  | "different_order";

/** Thrown to roll the transaction back. The message is written for the member. */
export class PlacementError extends Error {
  constructor(readonly code: PlacementCode, message: string, readonly discIds: string[] = []) {
    super(message);
    this.name = "PlacementError";
  }
}

export type OrderRequest = {
  memberId: string;
  /** The same key always returns the same order. */
  idempotencyKey: string;
  discIds: string[];
  service: "ground" | "priority";
  billing: PostalAddress & { orderNotes?: string };
  delivery: PostalAddress;
};

export type PlacedOrder = {
  orderId: string;
  boxId: string;
  boxNumber: number;
  slot: 1 | 2;
  /** Both orders are in: the box can be packed. */
  boxReady: boolean;
  /** What this order costs for shipping. 0, or the Priority price of the box. */
  shippingCents: number;
  replayed: boolean;
};

export async function placeOrderInBox(tx: Tx, request: OrderRequest): Promise<PlacedOrder> {
  await lockMember(tx, request.memberId);
  const earlier = await findPlaced(tx, request);
  if (earlier) return earlier;

  const at = now();
  const state = await readRentalState(request.memberId, at, tx);
  const plan = state.subscription;
  if (plan?.cancelAtPeriodEnd && plan.periodEnd && plan.periodEnd <= at) {
    throw new PlacementError("no_plan", "Your plan has ended. Choose a plan to place an order.");
  }
  if (await readUnpaidMonth(request.memberId, tx)) {
    throw new PlacementError("payment_due", "Your last monthly payment didn't go through. Pay it in My Account to place an order.");
  }
  const next = state.next;
  if (!next.ok) throw new PlacementError(next.code, next.message);

  const discs = await checkDiscs(tx, request.discIds, next.discsPerOrder, next.slot);
  const copies = await reserveCopies(tx, discs, at);
  const box = next.joinBoxId ? await joinBox(tx, next.joinBoxId, next.slot, request.service, at) : await openBox(tx, request, plan!.plan.slug, next.discsPerOrder, at);

  const orderId = randomUUID();
  await tx.insert(rentalOrders).values({
    id: orderId,
    memberId: request.memberId,
    idempotencyKey: request.idempotencyKey,
    shippingMethod: request.service,
    shippingCents: box.shippingCents,
    totalCents: box.shippingCents,
    boxId: box.id,
    slot: next.slot,
    billing: request.billing,
    delivery: request.delivery,
    createdAt: at,
  });
  await tx.insert(rentalOrderLines).values(
    discs.map((disc) => ({ orderId, lineId: randomUUID(), slug: disc.slug, title: discName(disc), format: disc.format, discId: disc.discId, copyId: copies.get(disc.discId)! })),
  );
  await takeOffLists(tx, request.memberId, discs);

  const boxReady = next.slot === box.ordersNeeded;
  const [member] = await tx.select({ email: users.email }).from(users).where(eq(users.id, request.memberId)).limit(1);
  const kind = boxReady ? "order_preparing" : "order_waiting";
  await queueEmail(tx, {
    kind,
    to: member!.email,
    memberId: request.memberId,
    dedupeKey: `${kind}:${orderId}`,
    data: { boxNumber: box.number, orderId, discs: discs.map((disc) => ({ name: discName(disc), format: disc.format })) },
    at,
  });
  return { orderId, boxId: box.id, boxNumber: box.number, slot: next.slot, boxReady, shippingCents: box.shippingCents, replayed: false };
}

/** The order this key already placed. A key that was used for other discs is refused. */
async function findPlaced(tx: Tx, request: OrderRequest): Promise<PlacedOrder | null> {
  const [order] = await tx
    .select({ id: rentalOrders.id, slot: rentalOrders.slot, shippingCents: rentalOrders.shippingCents, box: boxes })
    .from(rentalOrders)
    .innerJoin(boxes, eq(boxes.id, rentalOrders.boxId))
    .where(and(eq(rentalOrders.memberId, request.memberId), eq(rentalOrders.idempotencyKey, request.idempotencyKey)))
    .limit(1);
  if (!order) return null;
  const lines = await tx.select({ discId: rentalOrderLines.discId }).from(rentalOrderLines).where(eq(rentalOrderLines.orderId, order.id));
  const placed = lines.map((line) => line.discId).sort().join();
  if (placed !== [...request.discIds].sort().join()) {
    throw new PlacementError("different_order", "That order is already placed with other discs. Open your cart to start the next one.");
  }
  const slot = order.slot === 2 ? 2 : 1;
  return {
    orderId: order.id, boxId: order.box.id, boxNumber: order.box.number, slot, boxReady: order.box.status !== "open", shippingCents: order.shippingCents, replayed: true,
  };
}

/** The plans say "2 orders of 6", so an order is placed full. Set to false when Choovie allows smaller ones. */
export const ORDERS_MUST_BE_FULL = true;

/** The fewest discs an order can be placed with. */
export const fewestDiscs = (size: number) => (ORDERS_MUST_BE_FULL ? size : 1);

async function checkDiscs(tx: Tx, ids: string[], limit: number, slot: number): Promise<DiscView[]> {
  if (ids.length === 0) throw new PlacementError("no_discs", `Order ${slot} needs ${limit} discs. Add them from your queue.`);
  if (new Set(ids).size !== ids.length) throw new PlacementError("same_disc_twice", "Each disc can be in an order once.");
  if (ids.length < fewestDiscs(limit)) throw new PlacementError("order_not_full", `Order ${slot} needs ${limit} discs. Add ${limit - ids.length} more.`);
  if (ids.length > limit) {
    throw new PlacementError("too_many_discs", `Order ${slot} is full at ${limit} discs. Remove ${ids.length - limit} to place it.`);
  }
  const found = await readDiscs(ids, tx);
  const missing = ids.filter((id) => !found.has(id));
  if (missing.length > 0) throw new PlacementError("not_available", "One of these discs is no longer in our catalog. Remove it to place this order.", missing);
  const discs = ids.map((id) => found.get(id)!);
  const early = discs.find((disc) => disc.state === "soon" || disc.state === "gone");
  if (early) {
    const why = early.state === "soon" ? "is not out yet" : "is no longer available";
    throw new PlacementError("not_available", `${discName(early)} ${why}. Remove it to place this order.`, [early.discId]);
  }
  return discs;
}

/**
 * Take one copy per disc off the shelf. `skip locked` lets two members ask at the same moment without waiting:
 * whoever comes second for the last copy is told it is gone.
 */
async function reserveCopies(tx: Tx, discs: DiscView[], at: Date): Promise<Map<string, string>> {
  const taken = new Map<string, string>();
  for (const disc of discs) {
    const [copy] = await tx
      .select({ id: discCopies.id })
      .from(discCopies)
      .where(and(eq(discCopies.discId, disc.discId), eq(discCopies.status, "available")))
      .orderBy(asc(discCopies.code))
      .limit(1)
      .for("update", { skipLocked: true });
    if (copy) taken.set(disc.discId, copy.id);
  }
  const gone = discs.filter((disc) => !taken.has(disc.discId));
  if (gone.length > 0) {
    const names = gone.map((disc) => `${discName(disc)} on ${FORMAT_LABEL[disc.format]}`).join(", ");
    const swap = gone.length === 1 ? "Swap it for another disc" : "Swap them for other discs";
    throw new PlacementError("out_of_stock", `${names} just went out of stock. ${swap} to place this order.`, gone.map((disc) => disc.discId));
  }
  await tx.update(discCopies).set({ status: "reserved", updatedAt: at }).where(inArray(discCopies.id, [...taken.values()]));
  return taken;
}

type BoxForOrder = { id: string; number: number; ordersNeeded: number; shippingCents: number };

async function openBox(tx: Tx, request: OrderRequest, planSlug: string, discsPerOrder: number, at: Date): Promise<BoxForOrder> {
  const [box] = await tx
    .insert(boxes)
    .values({ memberId: request.memberId, planSlug, ordersNeeded: ORDERS_PER_BOX, discsPerOrder, service: request.service, openedAt: at })
    .returning({ id: boxes.id, number: boxes.number, ordersNeeded: boxes.ordersNeeded });
  return { ...box!, shippingCents: request.service === "priority" ? PRIORITY_SHIPPING_CENTS : 0 };
}

/** The second order completes the box. Asking for Priority costs nothing when the first order already paid for it. */
async function joinBox(tx: Tx, boxId: string, slot: number, service: OrderRequest["service"], at: Date): Promise<BoxForOrder> {
  const [box] = await tx.select().from(boxes).where(eq(boxes.id, boxId)).for("update");
  // Staff may have sent the first order alone a moment ago.
  if (!box || box.status !== "open") throw new PlacementError("boxes_out", "This box was just closed for packing. Open your queue to see what happens next.");
  const upgrade = service === "priority" && box.service !== "priority";
  const full = slot === box.ordersNeeded;
  if (full || upgrade) {
    await tx
      .update(boxes)
      .set({ ...(full ? { status: "ready", readyAt: at } : {}), ...(upgrade ? { service: "priority" } : {}) })
      .where(eq(boxes.id, boxId));
  }
  return { id: box.id, number: box.number, ordersNeeded: box.ordersNeeded, shippingCents: upgrade ? PRIORITY_SHIPPING_CENTS : 0 };
}

/** Ordered discs leave the cart and the queue. The rest of the queue closes up. */
async function takeOffLists(tx: Tx, memberId: string, discs: DiscView[]): Promise<void> {
  for (const disc of discs) {
    await tx.delete(cartLines).where(and(eq(cartLines.memberId, memberId), eq(cartLines.slug, disc.slug), eq(cartLines.format, disc.format)));
  }
  await tx.delete(queueItems).where(and(eq(queueItems.userId, memberId), inArray(queueItems.discId, discs.map((disc) => disc.discId))));
  await tx.execute(sql`update queue_items q set position = n.place
    from (select id, row_number() over (order by position) as place from queue_items where user_id = ${memberId}) n
    where q.id = n.id and q.position <> n.place`);
}
