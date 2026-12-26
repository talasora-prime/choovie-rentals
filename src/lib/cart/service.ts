// The cart is the order being built: a pick from the queue, never more discs than one order holds. The discs stay in the
// queue until the order is placed, so leaving the cart never loses anything.
import { and, eq, sql } from "drizzle-orm";
import { db, type DbOrTx, type Tx } from "@/db";
import { cartLines, discs, queueItems, titles } from "@/db/schema";
import { discName, readDiscs, type DiscView } from "@/lib/queue/discs";
import { putInQueue, queuedIds, readQueue } from "@/lib/queue/queue";
import { lockMember } from "@/lib/rentals/lock";
import { fewestDiscs } from "@/lib/rentals/placement";
import { readRentalState, type RentalState } from "@/lib/rentals/state";

export class CartError extends Error {
  constructor(readonly code: "unknown_disc" | "order_full" | "not_ready", message: string) {
    super(message);
    this.name = "CartError";
  }
}

/** `fewest`: with how many discs it can be placed. */
export type OrderSize = { slot: 1 | 2; size: number; fewest: number };
const sized = (slot: 1 | 2, size: number): OrderSize => ({ slot, size, fewest: fewestDiscs(size) });

/** The order the member builds next, also while it has to wait. Without a plan it is sized like the smallest one. */
export function orderBeingBuilt(state: Pick<RentalState, "next" | "live" | "subscription">): OrderSize {
  if (state.next.ok) return sized(state.next.slot, state.next.discsPerOrder);
  const open = state.live.find((box) => box.status === "open" && box.orders.length < box.ordersNeeded);
  return sized(open && open.orders.length > 0 ? 2 : 1, open?.discsPerOrder ?? state.subscription?.plan.atATime ?? 6);
}

async function cartIds(memberId: string, reader: DbOrTx): Promise<string[]> {
  const rows = await reader
    .select({ id: discs.id })
    .from(cartLines)
    .innerJoin(titles, eq(titles.slug, cartLines.slug))
    .innerJoin(discs, and(eq(discs.titleId, titles.id), eq(discs.format, cartLines.format)))
    .leftJoin(queueItems, and(eq(queueItems.userId, cartLines.memberId), eq(queueItems.discId, discs.id)))
    .where(eq(cartLines.memberId, memberId))
    .orderBy(sql`${queueItems.position} nulls first`, cartLines.title);
  return rows.map((row) => row.id);
}

/** Discs of the order being built, in queue order. */
export async function readCart(memberId: string, reader: DbOrTx = db()): Promise<DiscView[]> {
  const ids = await cartIds(memberId, reader);
  const found = await readDiscs(ids, reader);
  return ids.flatMap((id) => found.get(id) ?? []);
}

/** The number in the site header. */
export async function getHeaderCartCount(memberId: string): Promise<number> {
  return (await cartIds(memberId, db())).length;
}

async function inCart<T>(memberId: string, work: (tx: Tx, cart: DiscView[], order: { slot: 1 | 2; size: number }) => Promise<T>): Promise<T> {
  return db().transaction(async (tx) => {
    await lockMember(tx, memberId);
    const order = orderBeingBuilt(await readRentalState(memberId, undefined, tx));
    return work(tx, await readCart(memberId, tx), order);
  });
}

const full = (order: { slot: number; size: number }) => new CartError("order_full", `Order ${order.slot} is full at ${order.size} discs. Remove one to add another.`);

async function saveLines(tx: Tx, memberId: string, list: DiscView[]): Promise<void> {
  if (list.length === 0) return;
  await tx
    .insert(cartLines)
    .values(list.map((disc) => ({ memberId, slug: disc.slug, title: discName(disc), format: disc.format })))
    .onConflictDoNothing({ target: [cartLines.memberId, cartLines.slug, cartLines.format] });
}

async function dropLine(tx: Tx, memberId: string, disc: DiscView): Promise<void> {
  await tx.delete(cartLines).where(and(eq(cartLines.memberId, memberId), eq(cartLines.slug, disc.slug), eq(cartLines.format, disc.format)));
}

/** Discs that leave the cart are in the queue afterwards, at the top when they were not there. */
async function keepInQueue(tx: Tx, memberId: string, discIds: string[]): Promise<void> {
  let ids = await queuedIds(memberId, tx);
  for (const discId of discIds) {
    if (!ids.includes(discId)) ids = await putInQueue(tx, memberId, ids, discId, 0);
  }
}

/** Put one disc in the order being built. A disc that is already there stays once. */
export async function addToCart(memberId: string, discId: string): Promise<{ disc: DiscView; added: boolean; count: number }> {
  return inCart(memberId, async (tx, cart, order) => {
    const disc = (await readDiscs([discId], tx)).get(discId);
    if (!disc || disc.state === "gone") throw new CartError("unknown_disc", "That disc is not in our catalog.");
    if (cart.some((item) => item.discId === discId)) return { disc, added: false, count: cart.length };
    if (disc.state !== "ready") {
      throw new CartError("not_ready", `${discName(disc)} is ${disc.state === "soon" ? "not out yet" : "out of stock"}. Add it to your queue instead.`);
    }
    if (cart.length >= order.size) throw full(order);
    await saveLines(tx, memberId, [disc]);
    return { disc, added: true, count: cart.length + 1 };
  });
}

/** Start checkout with exactly these discs. Whatever else was in the cart goes back to the queue. */
export async function startOrder(memberId: string, discIds: string[]): Promise<void> {
  await inCart(memberId, async (tx, cart, order) => {
    if (discIds.length > order.size) throw full(order);
    const found = await readDiscs(discIds, tx);
    const chosen = discIds.flatMap((id) => found.get(id) ?? []).filter((disc) => disc.state === "ready");
    const leaving = cart.filter((disc) => !discIds.includes(disc.discId));
    for (const disc of leaving) await dropLine(tx, memberId, disc);
    await keepInQueue(tx, memberId, leaving.map((disc) => disc.discId));
    await saveLines(tx, memberId, chosen);
  });
}

/** Fill the free places with the next discs of the queue that are on the shelf. Returns how many were added. */
export async function fillFromQueue(memberId: string): Promise<number> {
  return inCart(memberId, async (tx, cart, order) => {
    const have = new Set(cart.map((disc) => disc.discId));
    const next = (await readQueue(memberId, tx)).filter((disc) => disc.state === "ready" && !have.has(disc.discId)).slice(0, Math.max(0, order.size - cart.length));
    await saveLines(tx, memberId, next);
    return next.length;
  });
}

export async function moveBackToQueue(memberId: string, discId: string): Promise<void> {
  await inCart(memberId, async (tx, cart) => {
    const disc = cart.find((item) => item.discId === discId);
    if (!disc) return;
    await dropLine(tx, memberId, disc);
    await keepInQueue(tx, memberId, [discId]);
  });
}
