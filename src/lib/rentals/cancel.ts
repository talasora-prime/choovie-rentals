// Staff cancel an order, or a whole box, that has not shipped. The discs go back on the shelf and to the top of the member's queue,
// and the order of the month is free again, because only placed orders count. No money moves and no email is sent by itself.
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { db, type Tx } from "@/db";
import { boxes, discIssues, rentalOrderLines, rentalOrders } from "@/db/schema";
import { audit } from "@/lib/audit";
import { now } from "@/lib/clock";
import { dollars } from "@/lib/plans";
import { putOnTop } from "@/lib/queue/queue";
import { boxItems, change, freeCopies, isId, lockBox, Refused, type Actor, type Database, type Done, type No } from "@/lib/staff/box-tx";
import { lockMember } from "./lock";

const discsText = (n: number) => (n === 1 ? "1 disc" : `${n} discs`);

/** `orderId` empty: the whole box. */
export async function cancelBeforeShipping(actor: Actor, input: { boxId: string; orderId?: string; reason: string }, database: Database = db()): Promise<Done | No> {
  const [found] = isId(input.boxId) ? await database.select({ memberId: boxes.memberId }).from(boxes).where(eq(boxes.id, input.boxId)) : [];
  if (!found) return { ok: false, message: "This box does not exist." };
  return change(database, async (tx) => {
    const at = now();
    // The member lock first, as when an order is placed: a second order never joins a box that is being cancelled.
    await lockMember(tx, found.memberId);
    const box = await lockBox(tx, input.boxId);
    const orders = await tx.select().from(rentalOrders).where(eq(rentalOrders.boxId, box.id)).orderBy(asc(rentalOrders.slot));
    const placed = orders.filter((order) => order.status === "placed");
    const wanted = input.orderId ? orders.filter((order) => order.id === input.orderId) : placed;
    if (input.orderId && wanted.length === 0) throw new Refused(`This order is not in box ${box.number}.`);
    if (box.status === "cancelled" || (input.orderId && wanted[0]!.status === "cancelled")) return { ok: true, repeat: true, message: input.orderId ? "This order is already cancelled." : `Box ${box.number} is already cancelled.` };
    if (box.status !== "open" && box.status !== "ready" && box.status !== "packed") throw new Refused(`Box ${box.number} has already shipped, so it cannot be cancelled.`);
    const reason = input.reason.trim().slice(0, 300);
    if (!reason) throw new Refused("Write down why it is cancelled.");

    const all = wanted.length === placed.length;
    const slots = wanted.map((order) => order.slot);
    const items = await boxItems(tx, box.id);
    const packed = items.some((item) => item.packed);
    const gone = items.filter((item) => item.kind === "order" && slots.includes(item.slot));
    const extras = items.filter((item) => item.kind === "replacement");

    const ids = wanted.map((order) => order.id);
    // The checkout key is released, so the same page can place a new order and never finds the cancelled one.
    if (ids.length) await tx.update(rentalOrders).set({ status: "cancelled", idempotencyKey: sql`${rentalOrders.idempotencyKey} || ':cancelled:' || ${rentalOrders.id}` }).where(inArray(rentalOrders.id, ids));
    // Also for the order that stays, because its box is not packed any more.
    if (placed.length) await tx.update(rentalOrderLines).set({ packedAt: null }).where(inArray(rentalOrderLines.orderId, placed.map((order) => order.id)));
    // Free replacements wait for the member's next box.
    if (extras.length) await tx.update(discIssues).set({ status: "open", replacementCopyId: null, replacementBoxId: null }).where(inArray(discIssues.id, extras.map((item) => item.id)));
    await freeCopies(tx, [...gone, ...extras].flatMap((item) => (item.copyId && item.copyStatus === "reserved" ? [item.copyId] : [])), at);
    await putOnTop(tx, box.memberId, gone.flatMap((item) => item.discId ?? []));

    if (all) await tx.update(boxes).set({ status: "cancelled", readyAt: null, packedAt: null, closedAt: at }).where(eq(boxes.id, box.id));
    else await reopen(tx, box.id);

    const paidCents = wanted.reduce((sum, order) => sum + order.shippingCents, 0);
    const codes = [...gone, ...extras].flatMap((item) => item.code ?? []);
    await audit(tx, {
      actorId: actor.id, action: all ? "box.cancelled" : "box.order_cancelled", entity: "box", entityId: box.id,
      data: { box: box.number, ...(all ? {} : { order: slots[0] }), codes, note: reason, ...(paidCents ? { paidCents } : {}) },
    });
    return {
      ok: true,
      message: [
        all ? `Box ${box.number} is cancelled.` : `Order ${slots[0]} is cancelled.`,
        codes.length ? `Put ${discsText(codes.length)} back on the shelf.` : "",
        !all && packed ? "Take out the other discs too, because the box waits for a second order again." : "",
        paidCents ? paidNote(paidCents) : "",
      ].filter(Boolean).join(" "),
    };
  });
}

export const paidNote = (cents: number) => `The member paid ${dollars(cents)} for Priority Mail. That is not refunded by itself.`;

/** The order that stays becomes order 1, and the box waits for a second one. It keeps Priority Mail, which may be paid. */
async function reopen(tx: Tx, boxId: string): Promise<void> {
  await tx.update(rentalOrders).set({ slot: 1 }).where(and(eq(rentalOrders.boxId, boxId), eq(rentalOrders.status, "placed")));
  await tx.update(boxes).set({ status: "open", readyAt: null, packedAt: null, singleRequestedAt: null }).where(eq(boxes.id, boxId));
}
