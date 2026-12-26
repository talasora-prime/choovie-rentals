// Label, replacement and damage fees. The member always gets an email first, and the money moves NOTICE_HOURS later at the earliest.
import { and, asc, desc, eq, inArray, like, lte, or, sql } from "drizzle-orm";
import { db, type Tx } from "@/db";
import { discIssues, emailOutbox, fees, payments, rentalOrderLines } from "@/db/schema";
import { audit } from "@/lib/audit";
import { FORMAT_LABEL } from "@/lib/catalog/types";
import { now } from "@/lib/clock";
import { deliveryIsLive } from "@/lib/mail/delivery";
import { queueEmail } from "@/lib/outbox";
import { payFor, type PaidResult } from "@/lib/payments";
import { finishPayment } from "@/lib/payments/open";
import { dollars } from "@/lib/plans";
import { boxItems, change, closeBoxIfDone, emailDiscs, emailOf, isId, lockBox, Refused, setCopyStatus, type Actor, type Box, type BoxItem, type Database, type Done, type No } from "@/lib/staff/box-tx";
import { LABEL_FEE_CENTS, NOTICE_HOURS } from "./rules";
import type { EmailKind } from "./types";

export type Fee = typeof fees.$inferSelect;

const discName = (item: Pick<BoxItem, "name" | "format">) => `${item.name} (${FORMAT_LABEL[item.format]})`;
const subjectOf = (item: BoxItem) => (item.kind === "order" ? `line:${item.id}` : `issue:${item.id}`);

/** Email the member about new fees and mark them notified. One email, however many discs. */
async function notify(tx: Tx, box: Box, kind: EmailKind, rows: Fee[], discsInMail: BoxItem[], at: Date, again = false): Promise<void> {
  const ids = rows.map((fee) => fee.id);
  await queueEmail(tx, {
    kind, to: await emailOf(tx, box.memberId), memberId: box.memberId, at, dedupeKey: `${kind}:${ids[0]}${again ? `:${at.toISOString()}` : ""}`,
    data: { boxNumber: box.number, amountCents: rows.reduce((sum, fee) => sum + fee.amountCents, 0), discs: kind === "purchase_notice" ? discsInMail.map((item) => ({ name: item.name, format: item.format, cents: item.replacementCents })) : emailDiscs(discsInMail), feeIds: ids },
  });
  await tx.update(fees).set({ status: "notified", notifiedAt: at }).where(inArray(fees.id, ids));
}

/** Waived by itself, because the return was scanned or came. Only waiveFee, a person's decision, writes down what the fee was before. */
const waivedByItself = sql`${fees.status} = 'waived' and not exists (select 1 from audit_log a where a.entity = 'fee' and a.entity_id = ${fees.id}::text and a.action = 'fee.waived' and a.data ? 'was')`;

/** Day 28 without a scan: a new label for $7.00. Returns false when this box already had it. */
export async function openLabelFee(tx: Tx, box: Box, at: Date): Promise<boolean> {
  const [fee] = await tx
    .insert(fees)
    .values({ memberId: box.memberId, boxId: box.id, kind: "label", subject: `box:${box.id}`, reason: `New return label for box ${box.number}`, amountCents: LABEL_FEE_CENTS, createdAt: at })
    .onConflictDoNothing({ target: [fees.kind, fees.subject] })
    .returning();
  if (!fee) return false;
  await notify(tx, box, "label_fee_notice", [fee], (await boxItems(tx, box.id)).filter((item) => !item.settled), at);
  await audit(tx, { actorId: null, action: "fee.notified", entity: "fee", entityId: fee.id, data: { kind: "label", box: box.number, amountCents: fee.amountCents } });
  return true;
}

/**
 * Day 60 and not received: the current replacement cost of every disc that is still out.
 * `again` is for staff only: it also reopens fees that ended by themselves when USPS scanned a return that then never arrived.
 * One that staff waived stays waived.
 */
export async function openReplacementFees(tx: Tx, actor: Actor, box: Box, at: Date, again = false): Promise<{ opened: number; withoutCost: number }> {
  const out = (await boxItems(tx, box.id)).filter((item) => !item.settled);
  const priced = out.filter((item) => item.replacementCents);
  const made: Fee[] = [];
  for (const item of priced) {
    const values = { memberId: box.memberId, boxId: box.id, kind: "replacement" as const, subject: subjectOf(item), reason: `Not returned: ${discName(item)}`, amountCents: item.replacementCents!, createdAt: at };
    const target = [fees.kind, fees.subject];
    const insert = tx.insert(fees).values(values);
    const [fee] = await (again
      ? insert.onConflictDoUpdate({ target, set: { amountCents: values.amountCents, createdAt: at, status: "pending", notifiedAt: null, paymentId: null }, setWhere: waivedByItself })
      : insert.onConflictDoNothing({ target })
    ).returning();
    if (fee) made.push(fee);
  }
  if (made.length > 0) {
    const subjects = new Set(made.map((fee) => fee.subject));
    await notify(tx, box, "purchase_notice", made, priced.filter((item) => subjects.has(subjectOf(item))), at, again);
    for (const fee of made) {
      await audit(tx, { actorId: actor.id, action: "fee.notified", entity: "fee", entityId: fee.id, data: { kind: "replacement", box: box.number, amountCents: fee.amountCents, reason: fee.reason } });
    }
  }
  return { opened: made.length, withoutCost: out.length - priced.length };
}

/**
 * Day 60, and the box came back without these discs. The rules only speak of whole boxes, so nobody is emailed or charged until staff
 * approve it. A fee that ended by itself when the return arrived is opened again, one that staff waived stays waived.
 */
export async function proposeMissingFees(tx: Tx, box: Box, at: Date): Promise<number> {
  const out = (await boxItems(tx, box.id)).filter((item) => !item.settled && item.replacementCents);
  let opened = 0;
  for (const item of out) {
    const [fee] = await tx
      .insert(fees)
      .values({ memberId: box.memberId, boxId: box.id, kind: "replacement", subject: subjectOf(item), reason: `Missing from the return: ${discName(item)}`, amountCents: item.replacementCents!, createdAt: at })
      .onConflictDoUpdate({
        target: [fees.kind, fees.subject],
        set: { amountCents: item.replacementCents!, reason: `Missing from the return: ${discName(item)}`, createdAt: at, status: "pending", notifiedAt: null, paymentId: null },
        setWhere: waivedByItself,
      })
      .returning();
    if (!fee) continue;
    opened += 1;
    await audit(tx, { actorId: null, action: "fee.proposed", entity: "fee", entityId: fee.id, data: { kind: "replacement", box: box.number, amountCents: fee.amountCents, reason: fee.reason } });
  }
  return opened;
}

/** New damage found at check-in. It only waits for a decision: no email and no charge until staff approve it. */
export async function proposeDamageFee(tx: Tx, box: Box, item: BoxItem, at: Date): Promise<boolean> {
  if (!item.replacementCents) return false;
  const rows = await tx
    .insert(fees)
    .values({ memberId: box.memberId, boxId: box.id, kind: "damage", subject: subjectOf(item), reason: `Came back damaged: ${discName(item)}`, amountCents: item.replacementCents, createdAt: at })
    .onConflictDoNothing({ target: [fees.kind, fees.subject] })
    .returning({ id: fees.id });
  return rows.length > 0;
}

/**
 * The return was scanned or a disc arrived before the money moved. `item` limits replacement fees to one disc, `label` includes the label fee.
 * A failed label fee stays for staff, because that label was sent. A payment that was started for a waived fee is closed by the daily job.
 */
export async function waiveForReturn(tx: Tx, box: Box, why: string, { item, label = true }: { item?: BoxItem; label?: boolean } = {}): Promise<number> {
  const uncharged = inArray(fees.status, ["pending", "notified"]);
  const waived = await tx
    .update(fees)
    .set({ status: "waived" })
    .where(
      and(
        eq(fees.boxId, box.id),
        or(
          label ? and(eq(fees.kind, "label"), uncharged) : undefined,
          and(eq(fees.kind, "replacement"), or(uncharged, eq(fees.status, "failed")), item ? eq(fees.subject, subjectOf(item)) : undefined),
        ),
      ),
    )
    .returning({ id: fees.id });
  for (const { id } of waived) await audit(tx, { actorId: null, action: "fee.waived", entity: "fee", entityId: id, data: { why } });
  return waived.length;
}

async function lockFee(tx: Tx, feeId: string): Promise<{ fee: Fee; box: Box | null }> {
  const [found] = isId(feeId) ? await tx.select({ boxId: fees.boxId }).from(fees).where(eq(fees.id, feeId)) : [];
  if (!found) throw new Refused("This fee does not exist.");
  const box = found.boxId ? await lockBox(tx, found.boxId) : null;
  const [fee] = await tx.select().from(fees).where(eq(fees.id, feeId)).for("update");
  return { fee: fee!, box };
}

/** Staff agree to charge for new damage, or for a disc that was missing from a return. This sends the email; the job charges it later. */
export function approveFee(actor: Actor, input: { feeId: string; amountCents: number }, database: Database = db()): Promise<Done | No> {
  return change(database, async (tx) => {
    const at = now();
    const { fee, box } = await lockFee(tx, input.feeId);
    if (fee.status === "notified" || fee.status === "charged") return { ok: true, repeat: true, message: "This fee was approved before." };
    if (fee.status !== "pending" || fee.kind === "label" || !box) throw new Refused("Only a fee that waits for a decision can be approved.");
    const item = (await boxItems(tx, box.id)).find((one) => subjectOf(one) === fee.subject);
    const most = item?.replacementCents ?? fee.amountCents;
    if (!Number.isInteger(input.amountCents) || input.amountCents < 1) throw new Refused("Enter an amount above $0.00.");
    if (input.amountCents > most) throw new Refused(`The most you can charge is the replacement cost, ${dollars(most)}.`);
    await tx.update(fees).set({ amountCents: input.amountCents }).where(eq(fees.id, fee.id));
    if (fee.kind === "replacement" && (await isBack(tx, fee, box))) throw new Refused("This disc is back or on its way.");
    // Always a new email: this fee may have had one before the return arrived.
    await notify(tx, box, fee.kind === "damage" ? "damage_notice" : "purchase_notice", [{ ...fee, amountCents: input.amountCents }], item ? [{ ...item, replacementCents: input.amountCents }] : [], at, fee.kind === "replacement");
    await audit(tx, { actorId: actor.id, action: "fee.approved", entity: "fee", entityId: fee.id, data: { amountCents: input.amountCents, box: box.number } });
    return { ok: true, message: `${dollars(input.amountCents)} approved. The member is emailed first, the charge follows after ${NOTICE_HOURS} hours.` };
  });
}

export function waiveFee(actor: Actor, input: { feeId: string; reason: string }, database: Database = db()): Promise<Done | No> {
  return change(database, async (tx) => {
    const { fee, box } = await lockFee(tx, input.feeId);
    if (fee.status === "waived") return { ok: true, repeat: true, message: "This fee was waived before." };
    if (fee.status === "charged") throw new Refused("This fee is already charged. A refund is made in the payment system.");
    const reason = input.reason.trim();
    if (!reason) throw new Refused("Write a short reason.");
    await tx.update(fees).set({ status: "waived" }).where(eq(fees.id, fee.id));
    await audit(tx, { actorId: actor.id, action: "fee.waived", entity: "fee", entityId: fee.id, data: { why: reason.slice(0, 300), was: fee.status } });
    const open = fee.kind === "replacement" && box && box.status !== "closed" ? ` Will the disc never come back? Mark it as lost on the page of box ${box.number}, so the box can close.` : "";
    return { ok: true, message: `${dollars(fee.amountCents)} waived.${open}` };
  });
}

/** Did the notice reach the member (or stay held, on the preview site), at least NOTICE_HOURS ago? */
async function noticeIsOldEnough(tx: Tx, fee: Fee, at: Date): Promise<boolean> {
  const [mail] = await tx
    .select({ status: emailOutbox.status, sentAt: emailOutbox.sentAt })
    .from(emailOutbox)
    .where(and(eq(emailOutbox.memberId, fee.memberId), sql`${emailOutbox.data} @> ${JSON.stringify({ feeIds: [fee.id] })}::jsonb`))
    .orderBy(desc(emailOutbox.createdAt))
    .limit(1);
  const arrived = mail?.status === "sent" || (mail?.status === "held" && !deliveryIsLive());
  if (!arrived || !fee.notifiedAt) return false;
  const from = Math.max(fee.notifiedAt.getTime(), mail?.sentAt?.getTime() ?? 0);
  return at.getTime() - from >= NOTICE_HOURS * 3_600_000;
}

export type ChargeOutcome = "charged" | "failed" | "unanswered" | "waived" | "waiting" | "skipped";

/** Thrown inside the payment: the fee was waived, or the disc came back, since we decided to charge. */
class NotOwed extends Error {}

/** A replacement fee ends when its disc is back, or when USPS has scanned the return since the notice. */
async function isBack(tx: Tx, fee: Fee, box: Box | null): Promise<boolean> {
  if (!box || fee.kind !== "replacement") return false;
  const item = (await boxItems(tx, box.id)).find((one) => subjectOf(one) === fee.subject);
  return !item || item.settled || Boolean(box.returnScannedAt && box.returnScannedAt > fee.createdAt);
}

/** One notice is one debt. Staff can open a waived fee again with a new notice, and that is a new debt. */
const feeKey = (fee: Fee) => `fee:${fee.id}:${fee.notifiedAt?.toISOString()}`;

/**
 * Charge one fee. Whether it is still owed is checked again inside the payment, with the member, the box and the fee locked,
 * right before the card is charged. So a disc that comes back first is never paid for, also when an earlier try got no answer.
 */
export async function chargeFee(actor: Actor, feeId: string, retry = false, database: Database = db()): Promise<ChargeOutcome> {
  const fee = await database.transaction(async (tx): Promise<ChargeOutcome | Fee> => {
    const { fee, box } = await lockFee(tx, feeId);
    if (fee.status !== "notified" && !(retry && fee.status === "failed")) return "skipped";
    if (!(await noticeIsOldEnough(tx, fee, now()))) return "waiting";
    if (await isBack(tx, fee, box)) {
      await tx.update(fees).set({ status: "waived" }).where(eq(fees.id, fee.id));
      await audit(tx, { actorId: actor.id, action: "fee.waived", entity: "fee", entityId: fee.id, data: { why: "The disc is back or on its way" } });
      return "waived";
    }
    // Waiting for its money again, so the next daily job finishes a retry that gets no answer.
    if (fee.status === "failed") await tx.update(fees).set({ status: "notified" }).where(eq(fees.id, fee.id));
    return fee;
  });
  if (typeof fee === "string") return fee;

  const key = feeKey(fee);
  let result: PaidResult<void>;
  try {
    result = await payFor({ memberId: fee.memberId, purpose: "fee", amountCents: fee.amountCents, description: fee.reason, idempotencyKey: key }, async (tx) => {
      const at = now();
      const { fee: fresh, box } = await lockFee(tx, feeId);
      if (fresh.status !== "notified" || feeKey(fresh) !== key || (await isBack(tx, fresh, box))) throw new NotOwed();
      await tx.update(fees).set({ status: "charged", chargedAt: new Date(Math.max(at.getTime(), fresh.notifiedAt!.getTime())) }).where(eq(fees.id, feeId));
      await audit(tx, { actorId: actor.id, action: "fee.charged", entity: "fee", entityId: feeId, data: { kind: fee.kind, amountCents: fee.amountCents } });
      if (fee.kind === "replacement" && box) await markPurchased(tx, box, fee.subject, at);
    });
  } catch (error) {
    if (error instanceof NotOwed) return "skipped";
    throw error;
  }
  if (result.ok) {
    await database.update(fees).set({ paymentId: result.paymentId }).where(and(eq(fees.id, feeId), eq(fees.status, "charged")));
    return result.replayed ? "skipped" : "charged";
  }
  // No answer: nobody knows if the money moved. The fee stays open, and the next run asks about the same payment.
  if (result.paymentId === null) return "unanswered";
  const { paymentId, error } = result;
  return database.transaction(async (tx): Promise<ChargeOutcome> => {
    const failed = await tx.update(fees).set({ status: "failed", paymentId }).where(and(eq(fees.id, feeId), eq(fees.status, "notified"), eq(fees.notifiedAt, fee.notifiedAt!))).returning({ id: fees.id });
    if (failed.length === 0) return "skipped";
    await audit(tx, { actorId: actor.id, action: "fee.failed", entity: "fee", entityId: feeId, data: { amountCents: fee.amountCents, error: error.slice(0, 200) } });
    return "failed";
  });
}

/** Charged for a disc that never came back: it belongs to the member now. */
async function markPurchased(tx: Tx, box: Box, subject: string, at: Date): Promise<void> {
  const item = (await boxItems(tx, box.id)).find((one) => subjectOf(one) === subject);
  if (!item || item.settled) return;
  if (item.kind === "order") await tx.update(rentalOrderLines).set({ condition: "purchased" }).where(eq(rentalOrderLines.lineId, item.id));
  else await tx.update(discIssues).set({ status: "closed" }).where(eq(discIssues.id, item.id));
  if (item.copyId) await setCopyStatus(tx, [item.copyId], "sold", at);
  if (await closeBoxIfDone(tx, box, at)) await audit(tx, { actorId: null, action: "box.closed", entity: "box", entityId: box.id, data: { why: "Every disc is back, lost or purchased" } });
}

/** Staff try a failed payment again. */
export async function retryFee(actor: Actor, feeId: string, database: Database = db()): Promise<Done | No> {
  try {
    const outcome = await chargeFee(actor, feeId, true, database);
    if (outcome === "charged") return { ok: true, message: "Charged." };
    if (outcome === "waived") return { ok: true, message: "Not charged: the disc is back or on its way. The fee is waived." };
    if (outcome === "failed") return { ok: false, message: "The payment failed again. The fee stays on the list." };
    if (outcome === "unanswered") return { ok: false, message: "The payment service did not answer. The next daily job asks again, and never charges twice." };
    if (outcome === "waiting") return { ok: false, message: `The member's email must be at least ${NOTICE_HOURS} hours old first.` };
    return { ok: false, message: "This fee is not waiting for a payment." };
  } catch (error) {
    if (error instanceof Refused) return { ok: false, message: error.message };
    throw error;
  }
}

/** Fees whose notice is old enough, also when an earlier try got no answer. */
export async function dueFees(at: Date, database: Database = db()): Promise<string[]> {
  const rows = await database
    .select({ id: fees.id })
    .from(fees)
    .where(and(eq(fees.status, "notified"), lte(fees.notifiedAt, new Date(at.getTime() - NOTICE_HOURS * 3_600_000))))
    .orderBy(asc(fees.notifiedAt));
  return rows.map((row) => row.id);
}

export type Closed = { dropped: number; refunded: number; waiting: number };

/**
 * Payments that were started for a fee nobody owes any more: it was waived, or the disc came back, before the answer was in.
 * Money that was taken goes back. Money that was not taken cannot be taken later. A fee that is still owed asks again by itself.
 */
export async function closeFeePayments(database: Database = db()): Promise<Closed> {
  const n: Closed = { dropped: 0, refunded: 0, waiting: 0 };
  const rows = await database.select().from(payments).where(and(eq(payments.status, "started"), like(payments.idempotencyKey, "fee:%")));
  for (const row of rows) {
    const [fee] = await database.select().from(fees).where(eq(fees.id, row.idempotencyKey.split(":")[1]!));
    if (fee?.status === "notified" && feeKey(fee) === row.idempotencyKey) continue;
    const result = await finishPayment(row).catch(() => "waiting" as const);
    if (result !== "applied") n[result] += 1;
  }
  return n;
}
