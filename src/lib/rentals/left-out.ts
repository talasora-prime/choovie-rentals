// A copy that is not where it should be while a box is packed: mark it as lost and take another one, or ship without the disc.
import { and, asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { boxes, discCopies, rentalOrderLines } from "@/db/schema";
import { audit } from "@/lib/audit";
import { FORMAT_LABEL } from "@/lib/catalog/types";
import { now } from "@/lib/clock";
import { queueEmail } from "@/lib/outbox";
import { putOnTop } from "@/lib/queue/queue";
import { boxItems, change, emailDiscs, emailOf, isId, lockBox, Refused, setCopyStatus, type Actor, type Box, type BoxItem, type Database, type Done, type No } from "@/lib/staff/box-tx";
import { finish, packProgress } from "./fulfilment";
import { lockMember } from "./lock";

const label = (item: BoxItem) => `${item.name} (${FORMAT_LABEL[item.format]})`;

function stillToPack(box: Box, items: BoxItem[], lineId: string): BoxItem {
  const item = items.find((one) => one.kind === "order" && one.id === lineId);
  if (!item) throw new Refused(`This disc is not in box ${box.number} any more.`);
  if (box.status !== "ready") throw new Refused(box.status === "packed" ? `Box ${box.number} is packed. Unpack it first.` : `Box ${box.number} is ${box.status}, so nothing in it can change.`);
  if (item.packed) throw new Refused(`${label(item)} is already in the box.`);
  return item;
}

/** `code` is the copy the packer looked for, so a second click never marks the next copy too. */
export function copyMissing(actor: Actor, input: { boxId: string; lineId: string; code: string }, database: Database = db()): Promise<Done | No> {
  return change(database, async (tx) => {
    const at = now();
    const box = await lockBox(tx, input.boxId);
    const item = stillToPack(box, await boxItems(tx, box.id), input.lineId);
    if (item.code !== input.code) return { ok: true, repeat: true, message: `${label(item)} has another copy now: ${item.code}.` };
    const [copy] = item.copyId ? await tx.select().from(discCopies).where(eq(discCopies.id, item.copyId)).for("update") : [];
    if (copy?.status === "lost") return { ok: true, repeat: true, message: `${copy.code} is already marked as lost.` };
    if (copy?.status !== "reserved") throw new Refused(`${input.code} is ${copy?.status ?? "not in the system"}, so it cannot be marked as lost here.`);
    await setCopyStatus(tx, [copy.id], "lost", at);
    // Another packer may be taking a copy at this moment, so skip the ones that are locked.
    const [other] = await tx.select({ id: discCopies.id, code: discCopies.code }).from(discCopies).where(and(eq(discCopies.discId, copy.discId), eq(discCopies.status, "available"))).orderBy(asc(discCopies.code)).limit(1).for("update", { skipLocked: true });
    if (other) {
      await setCopyStatus(tx, [other.id], "reserved", at);
      await tx.update(rentalOrderLines).set({ copyId: other.id }).where(eq(rentalOrderLines.lineId, item.id));
    }
    await audit(tx, { actorId: actor.id, action: "box.copy_missing", entity: "box", entityId: box.id, data: { box: box.number, code: copy.code, ...(other ? { instead: other.code } : {}) } });
    return { ok: true, message: `${copy.code} is marked as lost. ${other ? `Take ${other.code} instead.` : `No other copy of ${label(item)} is on the shelf. You can ship without it.`}` };
  });
}

/** No copy is left: the disc leaves the order and goes to the top of the member's queue. Nothing is charged, and the member gets an email. */
export async function shipWithoutDisc(actor: Actor, input: { boxId: string; lineId: string; reason: string }, database: Database = db()): Promise<Done | No> {
  const [found] = isId(input.boxId) ? await database.select({ memberId: boxes.memberId }).from(boxes).where(eq(boxes.id, input.boxId)) : [];
  if (!found) return { ok: false, message: "This box does not exist." };
  return change(database, async (tx) => {
    const at = now();
    await lockMember(tx, found.memberId);
    const box = await lockBox(tx, input.boxId);
    const items = await boxItems(tx, box.id);
    const item = stillToPack(box, items, input.lineId);
    if (item.copyStatus === "reserved") throw new Refused(`${item.code} should be on the shelf. Mark it as missing first.`);
    const [spare] = item.discId ? await tx.select({ code: discCopies.code }).from(discCopies).where(and(eq(discCopies.discId, item.discId), eq(discCopies.status, "available"))).orderBy(asc(discCopies.code)).limit(1) : [];
    if (spare) throw new Refused(`${spare.code} is on the shelf. Scan that copy.`);
    if (items.filter((one) => one.slot === item.slot).length < 2) throw new Refused("This is the only disc of the order. Cancel the order instead.");
    const reason = input.reason.trim().slice(0, 300);
    if (!reason) throw new Refused("Write a short reason. The member reads it.");
    await tx.delete(rentalOrderLines).where(eq(rentalOrderLines.lineId, item.id));
    if (item.discId) await putOnTop(tx, box.memberId, [item.discId]);
    await queueEmail(tx, {
      kind: "disc_left_out", to: await emailOf(tx, box.memberId), memberId: box.memberId, at,
      dedupeKey: `disc_left_out:${item.id}`, data: { boxNumber: box.number, discs: emailDiscs([item]), reason },
    });
    await audit(tx, { actorId: actor.id, action: "box.disc_left_out", entity: "box", entityId: box.id, data: { box: box.number, disc: label(item), ...(item.code ? { code: item.code } : {}), note: reason } });
    const { complete } = await packProgress(tx, box);
    if (complete) await finish(tx, actor, box, at);
    return { ok: true, message: `Box ${box.number} ships without ${label(item)}. The member gets an email.${complete ? " The box is complete." : ""}` };
  });
}
