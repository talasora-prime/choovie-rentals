// What staff do with a box: accept or decline a single order, pack by scanning, ship, deliver, record the return, check discs in.
// Every step is one transaction that locks the box first. Repeating a scan changes nothing and says so.
import { and, desc, eq, inArray, ne, sql } from "drizzle-orm";
import { db, type Tx } from "@/db";
import { boxes, discCopies, discIssues, discs, rentalOrderLines, rentalOrders, titles } from "@/db/schema";
import { audit } from "@/lib/audit";
import { FORMAT_LABEL, type DiscFormat } from "@/lib/catalog/types";
import { now, shopDay } from "@/lib/clock";
import { queueEmail } from "@/lib/outbox";
import { discName } from "@/lib/queue/disc-view";
import { labelOf } from "@/lib/queue/discs";
import { dayText } from "@/lib/staff/format";
import { boxItems, change, closeBoxIfDone, emailDiscs, emailOf, freeCopies, holdersOf, isId, lockBox, Refused, replacementsDue, setCopyStatus, type Actor, type Box, type BoxItem, type Database, type Done, type No } from "@/lib/staff/box-tx";
import { returnsOf } from "./arrivals";
import { normalizeDiscCode } from "./codes";
import { openReplacementFees, proposeDamageFee, waiveForReturn } from "./fees";
import { lockMember } from "./lock";
import { PURCHASE_DAY, RETURN_WINDOW_STARTS, returnView } from "./rules";
import { readRentalState } from "./state";
import type { CopyStatus, DiscCondition } from "./types";

const label = (disc: { name: string; format: DiscFormat }) => `${disc.name} (${FORMAT_LABEL[disc.format]})`;

/** Ship one order alone because the member asked. `note` is needed when they asked by email instead of on the site. */
export async function acceptSingleOrder(actor: Actor, input: { boxId: string; note?: string }, database: Database = db()): Promise<Done | No> {
  const [found] = isId(input.boxId) ? await database.select({ memberId: boxes.memberId }).from(boxes).where(eq(boxes.id, input.boxId)) : [];
  if (!found) return { ok: false, message: "This box does not exist." };
  return change(database, async (tx) => {
    const at = now();
    await lockMember(tx, found.memberId);
    const box = await lockBox(tx, input.boxId);
    if (box.shipSingle && box.status !== "open") return { ok: true, repeat: true, message: `Box ${box.number} already ships with one order.` };
    if (box.status !== "open") throw new Refused(`Box ${box.number} is not waiting for a second order.`);
    const note = input.note?.trim() ?? "";
    if (!box.singleRequestedAt && !note) throw new Refused("The member has not asked for this on the site. Write down how they asked.");
    const [order] = await tx.select({ id: rentalOrders.id }).from(rentalOrders).where(and(eq(rentalOrders.boxId, box.id), eq(rentalOrders.status, "placed")));
    const items = await boxItems(tx, box.id);
    if (!order || items.length === 0) throw new Refused("This box has no order yet.");
    await tx.update(boxes).set({ status: "ready", shipSingle: true, readyAt: at, singleRequestedAt: box.singleRequestedAt ?? at }).where(eq(boxes.id, box.id));
    await queueEmail(tx, {
      kind: "order_preparing", to: await emailOf(tx, box.memberId), memberId: box.memberId, at,
      dedupeKey: `order_preparing:${order.id}`, data: { boxNumber: box.number, orderId: order.id, discs: emailDiscs(items) },
    });
    await audit(tx, { actorId: actor.id, action: "box.single_accepted", entity: "box", entityId: box.id, data: { box: box.number, note: note.slice(0, 300) } });
    return { ok: true, message: `Box ${box.number} is ready to pack with one order.` };
  });
}

/** No to "ship order 1 alone". The member reads the reason in an email, and may ask again. */
export async function declineSingleOrder(actor: Actor, input: { boxId: string; reason: string }, database: Database = db()): Promise<Done | No> {
  const [found] = isId(input.boxId) ? await database.select({ memberId: boxes.memberId }).from(boxes).where(eq(boxes.id, input.boxId)) : [];
  if (!found) return { ok: false, message: "This box does not exist." };
  return change(database, async (tx) => {
    const at = now();
    await lockMember(tx, found.memberId);
    const box = await lockBox(tx, input.boxId);
    if (box.status !== "open") throw new Refused(`Box ${box.number} is not waiting for a second order any more.`);
    if (!box.singleRequestedAt) return { ok: true, repeat: true, message: "No request waits for an answer." };
    const reason = input.reason.trim().slice(0, 300);
    if (!reason) throw new Refused("Write a short reason. The member reads it.");
    await tx.update(boxes).set({ singleRequestedAt: null }).where(eq(boxes.id, box.id));
    await queueEmail(tx, {
      kind: "single_declined", to: await emailOf(tx, box.memberId), memberId: box.memberId, at,
      dedupeKey: `single_declined:${box.id}:${box.singleRequestedAt.toISOString()}`, data: { boxNumber: box.number, reason },
    });
    await audit(tx, { actorId: actor.id, action: "box.single_declined", entity: "box", entityId: box.id, data: { box: box.number, note: reason } });
    return { ok: true, message: `The member gets an email with your reason. Box ${box.number} waits for order 2.` };
  });
}

const COPY_PROBLEM: Record<Exclude<CopyStatus, "available">, string> = {
  reserved: "is promised to another order",
  out: "is out with a member",
  damaged: "is marked as damaged",
  lost: "is marked as lost",
  sold: "was sold to a member",
  retired: "is retired",
};

async function copyByCode(tx: Tx, typed: string) {
  const code = normalizeDiscCode(typed);
  if (!code) throw new Refused(`"${typed.trim().slice(0, 40)}" is not a disc code. A code looks like CH-7K3QF.`);
  const [found] = await tx.select({ id: discCopies.id }).from(discCopies).where(eq(discCopies.code, code)).for("update");
  if (!found) throw new Refused(`${code} is not in the system.`);
  const [row] = await tx
    .select({ id: discCopies.id, code: discCopies.code, status: discCopies.status, discId: discCopies.discId, format: discs.format, title: titles })
    .from(discCopies)
    .innerJoin(discs, eq(discs.id, discCopies.discId))
    .innerJoin(titles, eq(titles.id, discs.titleId))
    .where(eq(discCopies.id, found.id));
  const { title, ...copy } = row!;
  // With the season and disc of a show, as in the order. All discs of a season have the same name.
  return { ...copy, name: discName({ name: title.name, discLabel: labelOf(title.kind, title.seasonNumber, title.discNumber) }) };
}

export type PackResult = Done & { packed: number; total: number; complete: boolean };

/** What is still to scan. A replacement with no copy on the shelf waits for a later box. */
export async function packProgress(tx: Tx, box: Box) {
  const items = await boxItems(tx, box.id);
  const waiting = (await replacementsDue(tx, box.memberId)).filter((due) => due.available > 0);
  const packed = items.filter((item) => item.packed).length;
  return { items, packed, total: items.length + waiting.length, complete: items.length > 0 && packed === items.length && waiting.length === 0 };
}

export function packScan(actor: Actor, input: { boxId: string; code: string }, database: Database = db()): Promise<PackResult | No> {
  return change(database, async (tx) => {
    const at = now();
    const box = await lockBox(tx, input.boxId);
    if (box.status !== "ready" && box.status !== "packed") throw new Refused(`Box ${box.number} is ${box.status}, so it cannot be packed.`);
    const copy = await copyByCode(tx, input.code);
    const items = await boxItems(tx, box.id);
    const mine = items.find((item) => item.copyId === copy.id);
    if (mine?.packed) {
      const { packed, total } = await packProgress(tx, box);
      return { ok: true, repeat: true, message: `${label(copy)} is already in this box.`, packed, total, complete: box.status === "packed" };
    }
    if (box.status === "packed") throw new Refused(`Box ${box.number} is already packed. ${copy.code} does not belong in it.`);

    let swappedFrom: string | null = null;
    let freed = false;
    let replacement = false;
    if (mine) {
      if (copy.status !== "reserved" && copy.status !== "available") throw new Refused(`${copy.code} ${COPY_PROBLEM[copy.status]}. Scan another copy of ${label(copy)}.`);
      const other = (await holdersOf(tx, copy.id)).find((holder) => holder.id !== mine.id);
      if (other) throw new Refused(`${copy.code} is also promised to box ${other.number}. Scan another copy of ${label(copy)}.`);
      await tx.update(rentalOrderLines).set({ packedAt: at }).where(eq(rentalOrderLines.lineId, mine.id));
      await setCopyStatus(tx, [copy.id], "reserved", at);
    } else {
      if (copy.status !== "available") {
        const [other] = await holdersOf(tx, copy.id);
        throw new Refused(other ? `${copy.code} belongs to box ${other.number}, not to this one.` : `${copy.code} ${COPY_PROBLEM[copy.status]}.`);
      }
      const sameDisc = items.filter((item) => item.kind === "order" && item.discId === copy.discId);
      const line = sameDisc.find((item) => !item.packed);
      const due = (await replacementsDue(tx, box.memberId)).find((one) => one.discId === copy.discId);
      if (line) {
        swappedFrom = line.code;
        await tx.update(rentalOrderLines).set({ copyId: copy.id, packedAt: at }).where(eq(rentalOrderLines.lineId, line.id));
        freed = line.copyStatus === "reserved";
        if (line.copyId && freed) await freeCopies(tx, [line.copyId], at);
      } else if (due) {
        replacement = true;
        await tx.update(discIssues).set({ status: "replacing", replacementCopyId: copy.id, replacementBoxId: box.id }).where(eq(discIssues.id, due.issueId));
      } else if (sameDisc.length > 0) {
        throw new Refused(`${label(copy)} is already packed. Put ${copy.code} back on the shelf.`);
      } else {
        throw new Refused(`Wrong disc: ${label(copy)} was not ordered in box ${box.number}.`);
      }
      await setCopyStatus(tx, [copy.id], "reserved", at);
    }
    await audit(tx, { actorId: actor.id, action: "box.disc_packed", entity: "box", entityId: box.id, data: { box: box.number, code: copy.code, ...(swappedFrom ? { insteadOf: swappedFrom } : {}), ...(replacement ? { replacement } : {}) } });
    const { packed, total, complete } = await packProgress(tx, box);
    if (complete) await finish(tx, actor, box, at);
    const extra = replacement ? " Free replacement for a reported disc." : swappedFrom ? ` Swapped in for ${swappedFrom}.${freed ? ` That copy counts as on the shelf again. Is it missing or damaged? Mark it under Titles and stock.` : ""}` : "";
    return { ok: true, message: `${label(copy)} packed, ${packed} of ${total}.${extra}${complete ? " The box is complete." : ""}`, packed, total, complete };
  });
}

export async function finish(tx: Tx, actor: Actor, box: Box, at: Date, data: Record<string, unknown> = {}): Promise<void> {
  await tx.update(boxes).set({ status: "packed", packedAt: at }).where(eq(boxes.id, box.id));
  await audit(tx, { actorId: actor.id, action: "box.packed", entity: "box", entityId: box.id, data: { box: box.number, ...data } });
}

/** All ordered discs are in, but a free replacement cannot be found. It stays open for the member's next box. */
export function finishWithoutReplacements(actor: Actor, boxId: string, database: Database = db()): Promise<Done | No> {
  return change(database, async (tx) => {
    const box = await lockBox(tx, boxId);
    if (box.status === "packed") return { ok: true, repeat: true, message: `Box ${box.number} is packed.` };
    if (box.status !== "ready") throw new Refused(`Box ${box.number} is ${box.status}, so it cannot be packed.`);
    const { items } = await packProgress(tx, box);
    if (items.length === 0 || items.some((item) => !item.packed)) throw new Refused("Scan every ordered disc first.");
    await finish(tx, actor, box, now(), { replacementsLater: true });
    return { ok: true, message: `Box ${box.number} is packed. The replacement waits for the next box.` };
  });
}

/** Take everything out again and start over. The reserved copies stay reserved, replacements go back on the shelf. */
export function unpackBox(actor: Actor, boxId: string, database: Database = db()): Promise<Done | No> {
  return change(database, async (tx) => {
    const at = now();
    const box = await lockBox(tx, boxId);
    if (box.status !== "ready" && box.status !== "packed") throw new Refused(`Box ${box.number} is ${box.status}, so it cannot be unpacked.`);
    const items = await boxItems(tx, box.id);
    const lineIds = items.filter((item) => item.kind === "order" && item.packed).map((item) => item.id);
    const extras = items.filter((item) => item.kind === "replacement");
    if (box.status === "ready" && lineIds.length === 0 && extras.length === 0) return { ok: true, repeat: true, message: `Box ${box.number} is empty.` };
    if (lineIds.length) await tx.update(rentalOrderLines).set({ packedAt: null }).where(inArray(rentalOrderLines.lineId, lineIds));
    if (extras.length) {
      await tx.update(discIssues).set({ status: "open", replacementCopyId: null, replacementBoxId: null }).where(inArray(discIssues.id, extras.map((item) => item.id)));
      await freeCopies(tx, extras.filter((item) => item.copyStatus === "reserved").map((item) => item.copyId!), at);
    }
    await tx.update(boxes).set({ status: "ready", packedAt: null }).where(eq(boxes.id, box.id));
    await audit(tx, { actorId: actor.id, action: "box.unpacked", entity: "box", entityId: box.id, data: { box: box.number } });
    return { ok: true, message: `Box ${box.number} is unpacked.` };
  });
}

/**
 * A USPS domestic tracking number: 20 or 22 digits that start with 91 to 95. Label scanners also send the
 * ZIP code in front ("420" and 5 or 9 digits), which is cut off. Null when it cannot be one.
 */
export function normalizeTracking(input: string): string | null {
  const digits = input.replace(/[\s\u001d-]/g, "");
  if (!/^\d+$/.test(digits)) return null;
  const number = digits.startsWith("420") && (digits.length === 30 || digits.length === 34) ? digits.slice(-22) : digits;
  return /^9[1-5](\d{18}|\d{20})$/.test(number) ? number : null;
}

const BAD_TRACKING = "This is not a USPS tracking number. It has 20 or 22 digits and starts with 91 to 95.";

async function refuseUsedTracking(tx: Tx, box: Box, tracking: string): Promise<void> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${tracking}), 1)`);
  const [other] = await tx.select({ number: boxes.number }).from(boxes).where(and(eq(boxes.trackingNumber, tracking), ne(boxes.id, box.id)));
  if (other) throw new Refused(`Box ${other.number} already has this tracking number.`);
}

export type ShipResult = Done;
export type ShipRefusal = No & { paused?: boolean };

export async function shipBox(actor: Actor, input: { boxId: string; tracking: string; overruleReason?: string }, database: Database = db()): Promise<ShipResult | ShipRefusal> {
  let paused = false;
  const result = await change(database, async (tx) => {
    const at = now();
    const box = await lockBox(tx, input.boxId);
    const tracking = normalizeTracking(input.tracking);
    if (!tracking) throw new Refused(BAD_TRACKING);
    if (box.shippedAt) {
      if (box.trackingNumber === tracking) return { ok: true, repeat: true, message: `Box ${box.number} has already shipped.` };
      throw new Refused(`Box ${box.number} has already shipped with tracking number ${box.trackingNumber}.`);
    }
    if (box.status !== "packed") throw new Refused(`Pack box ${box.number} first.`);
    await refuseUsedTracking(tx, box, tracking);
    const items = await boxItems(tx, box.id);
    const wrong = items.find((item) => item.copyStatus !== "reserved" || !item.packed);
    if (wrong) throw new Refused(`${label(wrong)} ${wrong.code ?? ""} is no longer good to ship. Unpack the box and scan another copy.`);
    const reason = input.overruleReason?.trim() ?? "";
    paused = (await readRentalState(box.memberId, at, tx)).shippingPaused;
    if (paused && !reason) throw new Refused("Shipping to this member is paused: another box is past its return date. Write a reason to ship anyway.");
    await tx.update(boxes).set({ status: "shipped", shippedAt: at, trackingNumber: tracking }).where(eq(boxes.id, box.id));
    await setCopyStatus(tx, items.map((item) => item.copyId!), "out", at);
    await queueEmail(tx, {
      kind: "box_shipped", to: await emailOf(tx, box.memberId), memberId: box.memberId, at, dedupeKey: `box_shipped:${box.id}`,
      data: { boxNumber: box.number, trackingNumber: tracking, service: box.service, discs: emailDiscs(items), hasWindow: shopDay(at) >= RETURN_WINDOW_STARTS },
    });
    await audit(tx, { actorId: actor.id, action: "box.shipped", entity: "box", entityId: box.id, data: { box: box.number, tracking, ...(paused ? { pauseOverruled: reason.slice(0, 300) } : {}) } });
    return { ok: true, message: `Box ${box.number} is shipped.` };
  });
  return result.ok ? result : { ...result, paused };
}

/** Correct a typing mistake. The member's email is not sent again. */
export function correctTracking(actor: Actor, input: { boxId: string; tracking: string }, database: Database = db()): Promise<Done | No> {
  return change(database, async (tx) => {
    const box = await lockBox(tx, input.boxId);
    const tracking = normalizeTracking(input.tracking);
    if (!tracking) throw new Refused(BAD_TRACKING);
    if (!box.shippedAt || box.status === "closed") throw new Refused("Only a box that is out has a tracking number to correct.");
    if (box.trackingNumber === tracking) return { ok: true, repeat: true, message: "The tracking number is the same." };
    await refuseUsedTracking(tx, box, tracking);
    await tx.update(boxes).set({ trackingNumber: tracking }).where(eq(boxes.id, box.id));
    await audit(tx, { actorId: actor.id, action: "box.tracking_corrected", entity: "box", entityId: box.id, data: { box: box.number, from: box.trackingNumber, to: tracking } });
    return { ok: true, message: "Tracking number corrected." };
  });
}

/** Staff type the day USPS shows. Rules only look at the day, so noon stands for a day in the past. */
function momentOfDay(day: string | undefined, notBefore: Date, at: Date, what: string): Date {
  const today = shopDay(at);
  const wanted = day?.trim() || today;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(wanted) || Number.isNaN(Date.parse(`${wanted}T18:00:00Z`))) throw new Refused("Enter the day as year-month-day.");
  if (wanted > today) throw new Refused(`The ${what} cannot be in the future.`);
  if (wanted < shopDay(notBefore)) throw new Refused(`The ${what} cannot be before ${dayText(notBefore)}.`);
  return wanted === today ? at : new Date(`${wanted}T18:00:00Z`);
}

export function markDelivered(actor: Actor, input: { boxId: string; day?: string }, database: Database = db()): Promise<Done | No> {
  return change(database, async (tx) => {
    const at = now();
    const box = await lockBox(tx, input.boxId);
    if (box.deliveredAt) return { ok: true, repeat: true, message: `Box ${box.number} was delivered on ${dayText(box.deliveredAt)}.` };
    // A box can come back before anybody marked it as delivered. The day still counts for the discs that are missing from it.
    if (box.status !== "shipped" && box.status !== "returning") throw new Refused(`Box ${box.number} is ${box.status}, so it cannot be delivered.`);
    const deliveredAt = momentOfDay(input.day, box.shippedAt!, at, "delivery day");
    if (box.returnScannedAt && shopDay(deliveredAt) > shopDay(box.returnScannedAt)) throw new Refused(`The delivery day cannot be after the return, ${dayText(box.returnScannedAt)}.`);
    await tx.update(boxes).set({ status: box.status === "shipped" ? "delivered" : box.status, deliveredAt }).where(eq(boxes.id, box.id));
    await audit(tx, { actorId: actor.id, action: "box.delivered", entity: "box", entityId: box.id, data: { box: box.number, day: shopDay(deliveredAt) } });
    const { dueDay } = returnView({ ...box, deliveredAt, lastArrivalAt: null }, at);
    return { ok: true, message: `Box ${box.number} is delivered.${dueDay ? ` The return date is ${dayText(dueDay)}.` : " No return date: it shipped before 2027."}` };
  });
}

export type DeliveredResult = { ok: boolean; message: string; done: number };

/** Boxes that USPS delivered on the same day. Each one is its own change, so one that cannot be marked never holds back the others. */
export async function markManyDelivered(actor: Actor, input: { boxIds: string[]; day?: string }, database: Database = db()): Promise<DeliveredResult> {
  const ids = [...new Set(input.boxIds)].slice(0, 100);
  if (ids.length === 0) return { ok: false, message: "Tick the boxes that arrived.", done: 0 };
  const problems = new Set<string>();
  let done = 0;
  for (const boxId of ids) {
    const result = await markDelivered(actor, { boxId, day: input.day }, database);
    if (result.ok && !result.repeat) done += 1;
    else {
      const [box] = isId(boxId) ? await database.select({ number: boxes.number }).from(boxes).where(eq(boxes.id, boxId)) : [];
      problems.add(result.ok || !box ? result.message : `Box ${box.number}: ${result.message}`);
    }
  }
  const said = done ? `${done} ${done === 1 ? "box is" : "boxes are"} delivered.` : "No box was changed.";
  return { ok: problems.size === 0, message: [said, ...problems].join(" "), done };
}

/**
 * USPS scanned the return package. Ends the shipping pause and waives fees that were not charged yet.
 * Also for a second package, with discs that were missing from the first one.
 */
export function returnScanned(actor: Actor, input: { boxId: string; day?: string; tracking?: string }, database: Database = db()): Promise<Done | No> {
  return change(database, async (tx) => {
    const at = now();
    const box = await lockBox(tx, input.boxId);
    const { partlyBack, lastArrivalAt } = await returnsOf(tx, box, at);
    if (box.returnScannedAt && !partlyBack) return { ok: true, repeat: true, message: `The return of box ${box.number} was scanned on ${dayText(box.returnScannedAt)}.` };
    if (!partlyBack && box.status !== "shipped" && box.status !== "delivered") throw new Refused(`Box ${box.number} is ${box.status}, so there is no return to scan.`);
    const typed = input.tracking?.trim();
    const tracking = typed ? normalizeTracking(typed) : null;
    if (typed && !tracking) throw new Refused(BAD_TRACKING);
    const scanned = momentOfDay(input.day, partlyBack ? lastArrivalAt! : (box.deliveredAt ?? box.shippedAt!), at, "scan day");
    // On the day of the last check-in, the second package still comes after it.
    const scannedAt = partlyBack && scanned <= lastArrivalAt! ? new Date(lastArrivalAt!.getTime() + 1) : scanned;
    await tx.update(boxes).set({ status: "returning", returnScannedAt: scannedAt, returnTrackingNumber: tracking ?? box.returnTrackingNumber }).where(eq(boxes.id, box.id));
    const waived = await waiveForReturn(tx, box, "USPS scanned the return before the charge");
    await audit(tx, { actorId: actor.id, action: "box.return_scanned", entity: "box", entityId: box.id, data: { box: box.number, day: shopDay(scannedAt), waived } });
    return { ok: true, message: `${partlyBack ? `The rest of box ${box.number}` : `Box ${box.number}`} is on its way back.${waived ? ` ${waived} uncharged ${waived === 1 ? "fee" : "fees"} waived.` : ""}` };
  });
}

/** After day 28 the member gets a new return label. Staff make it and note its number here. For missing discs there is no fee by itself. */
export function recordNewLabel(actor: Actor, input: { boxId: string; tracking: string }, database: Database = db()): Promise<Done | No> {
  return change(database, async (tx) => {
    const box = await lockBox(tx, input.boxId);
    const tracking = normalizeTracking(input.tracking);
    if (!tracking) throw new Refused(BAD_TRACKING);
    if (box.returnTrackingNumber === tracking) return { ok: true, repeat: true, message: "This label is already noted." };
    if (box.status !== "delivered" && !(await returnsOf(tx, box, now())).partlyBack) throw new Refused("A new return label is only for a box that is with the member.");
    await tx.update(boxes).set({ returnTrackingNumber: tracking }).where(eq(boxes.id, box.id));
    await audit(tx, { actorId: actor.id, action: "box.new_label", entity: "box", entityId: box.id, data: { box: box.number, tracking } });
    return { ok: true, message: `New return label noted for box ${box.number}.` };
  });
}

export type CheckInCondition = Exclude<DiscCondition, "purchased">;
export type CheckInResult = Done & { boxId: string; boxNumber: number; left: number; closed: boolean; damageFee: boolean };

/** Check in one disc by its code. The code finds the box. "lost" means it did not arrive and will not. */
export async function checkInDisc(actor: Actor, input: { code: string; condition: CheckInCondition }, database: Database = db()): Promise<CheckInResult | No> {
  const code = normalizeDiscCode(input.code);
  if (!code) return { ok: false, message: `"${input.code.trim().slice(0, 40)}" is not a disc code. A code looks like CH-7K3QF.` };
  const [known] = await database.select({ id: discCopies.id }).from(discCopies).where(eq(discCopies.code, code));
  if (!known) return { ok: false, message: `${code} is not in the system.` };
  const boxId = (await holdersOf(database, known.id))[0]?.boxId ?? (await lastBoxOf(database, known.id))?.id;
  if (!boxId) return { ok: false, message: `${code} has not been sent to anyone.` };
  return change(database, async (tx) => {
    const at = now();
    const box = await lockBox(tx, boxId);
    const copy = await copyByCode(tx, code);
    const items = await boxItems(tx, box.id);
    const item = items.find((one) => one.copyId === copy.id && !one.settled) ?? items.find((one) => one.copyId === copy.id);
    if (!item) throw new Refused(`${code} was just moved to another box. Scan it again.`);
    const left = () => items.filter((one) => !one.settled && one !== item).length;
    const about = { boxId: box.id, boxNumber: box.number, damageFee: false };
    if (item.condition === "purchased") throw new Refused(`${code} was charged as not returned from box ${box.number}, so it belongs to the member. Agree with them what to do.`);
    if (item.settled) return { ok: true, repeat: true, message: `${label(item)} was already checked in from box ${box.number}.`, left: left(), closed: box.status === "closed", ...about };
    if (!["shipped", "delivered", "returning"].includes(box.status)) throw new Refused(`${code} is still here, in box ${box.number}, which has not shipped.`);

    const arrived = input.condition !== "lost";
    let condition = input.condition;
    const [reported] = item.kind === "order" && arrived ? await tx.select({ note: discIssues.note }).from(discIssues).where(eq(discIssues.lineId, item.id)) : [];
    if (reported && condition === "damaged") condition = "damaged_reported";
    if (item.kind === "order") await tx.update(rentalOrderLines).set({ condition, checkedInAt: at }).where(eq(rentalOrderLines.lineId, item.id));
    else await tx.update(discIssues).set({ status: "closed" }).where(eq(discIssues.id, item.id));
    await setCopyStatus(tx, [copy.id], condition === "ok" ? "available" : condition === "lost" ? "lost" : "damaged", at);

    let current = box;
    if (!arrived) {
      await waiveForReturn(tx, box, "Staff marked the disc as lost", { item, label: false });
    } else if (box.status === "returning") {
      await waiveForReturn(tx, box, "The disc arrived before the charge", { item });
    } else {
      // The package is here, so USPS had it, also when nobody recorded the scan.
      await waiveForReturn(tx, box, "The return arrived before the charge");
      const seen = { status: "returning" as const, returnScannedAt: at };
      await tx.update(boxes).set(seen).where(eq(boxes.id, box.id));
      current = { ...box, ...seen };
    }
    const damageFee = condition === "damaged" && (await proposeDamageFee(tx, box, item, at));
    await audit(tx, { actorId: actor.id, action: "disc.checked_in", entity: "box", entityId: box.id, data: { box: box.number, code, condition, ...(item.kind === "replacement" && arrived ? { arrivedAt: at.toISOString() } : {}) } });
    const closed = await closeBoxIfDone(tx, current, at);
    if (closed) await audit(tx, { actorId: actor.id, action: "box.closed", entity: "box", entityId: box.id, data: { box: box.number } });
    const said = { ok: "checked in", damaged: "checked in as damaged", damaged_reported: "checked in as damaged, reported by the member", lost: "marked as lost" }[condition];
    const fee = damageFee ? " Decide about the damage fee on the Fees page." : "";
    const test = reported && condition === "ok" ? ` The member reported it as damaged${reported.note ? `: "${reported.note}"` : ""}. Play it before it goes out again.` : "";
    const rest = closed ? ` Box ${box.number} is complete and closed.` : ` ${left()} still out in box ${box.number}.`;
    return { ok: true, message: `${label(item)} ${said}.${test}${rest}${fee}`, left: left(), closed, ...about, damageFee };
  });
}

/** The last box a copy was in, so a second scan of a finished disc can say where it was. */
async function lastBoxOf(reader: Pick<Tx, "select">, copyId: string): Promise<{ id: string } | null> {
  const [ordered] = await reader
    .select({ id: boxes.id, at: boxes.openedAt })
    .from(rentalOrderLines)
    .innerJoin(rentalOrders, eq(rentalOrders.id, rentalOrderLines.orderId))
    .innerJoin(boxes, eq(boxes.id, rentalOrders.boxId))
    .where(and(eq(rentalOrderLines.copyId, copyId), sql`${rentalOrderLines.condition} is not null`))
    .orderBy(desc(boxes.openedAt))
    .limit(1);
  const [extra] = await reader
    .select({ id: boxes.id, at: boxes.openedAt })
    .from(discIssues)
    .innerJoin(boxes, eq(boxes.id, discIssues.replacementBoxId))
    .where(and(eq(discIssues.replacementCopyId, copyId), eq(discIssues.status, "closed")))
    .orderBy(desc(boxes.openedAt))
    .limit(1);
  if (ordered && extra) return ordered.at > extra.at ? ordered : extra;
  return ordered ?? extra ?? null;
}

/** The member told us a disc arrived damaged. The free replacement then goes into their next box. */
export function reportIssue(actor: Actor, input: { boxId: string; lineId: string; note: string }, database: Database = db()): Promise<Done | No> {
  return change(database, async (tx) => {
    const at = now();
    const box = await lockBox(tx, input.boxId);
    const item = (await boxItems(tx, box.id)).find((one) => one.kind === "order" && one.id === input.lineId);
    if (!item) throw new Refused("This disc is not in the box.");
    if (!box.shippedAt) throw new Refused("The box has not shipped yet. Swap the copy while packing.");
    if (item.settled) throw new Refused("This disc is already checked in.");
    const [issue] = await tx
      .insert(discIssues)
      .values({ memberId: box.memberId, lineId: item.id, copyId: item.copyId, note: input.note.trim().slice(0, 500), reportedAt: at })
      .onConflictDoNothing({ target: discIssues.lineId })
      .returning({ id: discIssues.id });
    if (!issue) return { ok: true, repeat: true, message: `${label(item)} was reported before.` };
    await audit(tx, { actorId: actor.id, action: "disc.issue_reported", entity: "box", entityId: box.id, data: { box: box.number, code: item.code } });
    return { ok: true, message: `${label(item)} is reported. A free replacement goes into the next box.` };
  });
}

/** USPS scanned the return but it did not arrive by day 60. The job leaves this to staff: charge the missing discs. */
export function chargeMissingDiscs(actor: Actor, boxId: string, database: Database = db()): Promise<Done | No> {
  return change(database, async (tx) => {
    const at = now();
    const box = await lockBox(tx, boxId);
    const { hasWindow, daysOut, partlyBack } = await returnsOf(tx, box, at);
    if (partlyBack) throw new Refused(`Some discs of box ${box.number} are back. From day ${PURCHASE_DAY}, decide about each missing one on the Fees page.`);
    if (box.status !== "returning" || !hasWindow || (daysOut ?? 0) < PURCHASE_DAY) {
      throw new Refused(`Missing discs can be charged from day ${PURCHASE_DAY} after delivery, when the return was scanned but did not arrive.`);
    }
    const { opened, withoutCost } = await openReplacementFees(tx, actor, box, at, true);
    if (opened === 0) return { ok: true, repeat: true, message: withoutCost ? "These discs have no replacement cost." : "The missing discs were charged or waived before." };
    return { ok: true, message: `${opened} missing ${opened === 1 ? "disc" : "discs"}: the member is emailed first, the charge follows later.` };
  });
}
