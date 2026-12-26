// The return rules for one box: day 16 reminder, day 22 overdue, day 28 label fee, day 60 purchase.
// Discs missing from a box that came back go through the same days, but nothing is charged for them by itself. Safe to run again at any time.
import { and, asc, eq, inArray, isNotNull, isNull, or } from "drizzle-orm";
import { db, type Tx } from "@/db";
import { boxes, emailOutbox } from "@/db/schema";
import { audit } from "@/lib/audit";
import { now, shopDay } from "@/lib/clock";
import { deliveryIsLive } from "@/lib/mail/delivery";
import { queueEmail } from "@/lib/outbox";
import { boxItems, emailDiscs, emailOf, lockBox, type Database } from "@/lib/staff/box-tx";
import { partlyBack, returnsOf } from "./arrivals";
import { openLabelFee, openReplacementFees, proposeMissingFees } from "./fees";

export type ReturnStep = "none" | "reminded" | "overdue" | "label_fee" | "purchase" | "to_decide";

/** Boxes the rules may apply to: delivered and no scan of the return yet, or only some of the discs are back. */
export async function boxesToWatch(database: Database = db()): Promise<string[]> {
  const rows = await database
    .select({ id: boxes.id })
    .from(boxes)
    .where(and(isNotNull(boxes.deliveredAt), or(and(eq(boxes.status, "delivered"), isNull(boxes.returnScannedAt)), partlyBack())))
    .orderBy(asc(boxes.deliveredAt));
  return rows.map((row) => row.id);
}

/** Did the reminder or the overdue email go out on an earlier Milwaukee day? On the preview site, "held" counts as gone out. */
async function heardBefore(tx: Tx, about: string, at: Date): Promise<boolean> {
  const mails = await tx
    .select({ sentAt: emailOutbox.sentAt, createdAt: emailOutbox.createdAt })
    .from(emailOutbox)
    .where(and(inArray(emailOutbox.dedupeKey, [`return_reminder:${about}`, `return_overdue:${about}`]), inArray(emailOutbox.status, deliveryIsLive() ? ["sent"] : ["sent", "held"])));
  return mails.some((mail) => shopDay(mail.sentAt ?? mail.createdAt) < shopDay(at));
}

export function applyReturnRules(boxId: string, database: Database = db()): Promise<ReturnStep> {
  return database.transaction(async (tx) => {
    const at = now();
    // Read again under the lock: a scan or check-in may have come first.
    const box = await lockBox(tx, boxId);
    const view = await returnsOf(tx, box, at);
    const { dueDay, partlyBack: partly, lastArrivalAt } = view;
    if (box.status !== "delivered" && !partly) return "none";
    // Staff may still be scanning this box, so what is missing is only sure on the next day.
    if (partly && shopDay(lastArrivalAt!) >= shopDay(at)) return "none";
    // An email about the whole box does not say which discs are missing, so those have emails of their own.
    const about = partly ? `${box.id}:missing` : box.id;
    // A fee is never the first thing a member hears about a return, also when the job was off for weeks.
    const stage = (view.stage === "label_fee" || view.stage === "purchase") && !(await heardBefore(tx, about, at)) ? "overdue" : view.stage;
    if (stage === "remind" || stage === "overdue") {
      const kind = stage === "remind" ? "return_reminder" : "return_overdue";
      const queued = await queueEmail(tx, {
        kind, to: await emailOf(tx, box.memberId), memberId: box.memberId, at,
        dedupeKey: `${kind}:${about}`,
        data: { boxNumber: box.number, dueDay, ...(partly ? { missing: emailDiscs((await boxItems(tx, box.id)).filter((item) => !item.settled)) } : {}) },
      });
      if (!queued) return "none";
      await audit(tx, { actorId: null, action: stage === "remind" ? "box.reminded" : "box.overdue", entity: "box", entityId: box.id, data: { box: box.number, dueDay, ...(partly ? { missing: true } : {}) } });
      return stage === "remind" ? "reminded" : "overdue";
    }
    if (stage === "label_fee") return (await openLabelFee(tx, box, at)) ? "label_fee" : "none";
    if (stage === "purchase" && partly) return (await proposeMissingFees(tx, box, at)) > 0 ? "to_decide" : "none";
    if (stage === "purchase") return (await openReplacementFees(tx, { id: null }, box, at)).opened > 0 ? "purchase" : "none";
    return "none";
  });
}
