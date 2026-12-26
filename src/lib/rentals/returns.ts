// The return rules for one box: day 16 reminder, day 22 overdue, day 28 label fee, day 60 purchase. Safe to run again at any time.
import { and, asc, eq, inArray, isNotNull, isNull } from "drizzle-orm";
import { db, type Tx } from "@/db";
import { boxes, emailOutbox } from "@/db/schema";
import { audit } from "@/lib/audit";
import { now, shopDay } from "@/lib/clock";
import { deliveryIsLive } from "@/lib/mail/delivery";
import { queueEmail } from "@/lib/outbox";
import { emailOf, lockBox, type Database } from "@/lib/staff/box-tx";
import { openLabelFee, openReplacementFees } from "./fees";
import { returnView } from "./rules";

export type ReturnStep = "none" | "reminded" | "overdue" | "label_fee" | "purchase";

/** Boxes the rules may apply to: delivered, no scan of the return yet. */
export async function boxesToWatch(database: Database = db()): Promise<string[]> {
  const rows = await database
    .select({ id: boxes.id })
    .from(boxes)
    .where(and(eq(boxes.status, "delivered"), isNotNull(boxes.deliveredAt), isNull(boxes.returnScannedAt)))
    .orderBy(asc(boxes.deliveredAt));
  return rows.map((row) => row.id);
}

/** Did the reminder or the overdue email go out on an earlier Milwaukee day? On the preview site, "held" counts as gone out. */
async function heardBefore(tx: Tx, boxId: string, at: Date): Promise<boolean> {
  const mails = await tx
    .select({ sentAt: emailOutbox.sentAt, createdAt: emailOutbox.createdAt })
    .from(emailOutbox)
    .where(and(inArray(emailOutbox.dedupeKey, [`return_reminder:${boxId}`, `return_overdue:${boxId}`]), inArray(emailOutbox.status, deliveryIsLive() ? ["sent"] : ["sent", "held"])));
  return mails.some((mail) => shopDay(mail.sentAt ?? mail.createdAt) < shopDay(at));
}

export function applyReturnRules(boxId: string, database: Database = db()): Promise<ReturnStep> {
  return database.transaction(async (tx) => {
    const at = now();
    // Read again under the lock: a scan or check-in may have come first.
    const box = await lockBox(tx, boxId);
    if (box.status !== "delivered") return "none";
    const view = returnView(box, at);
    const { dueDay } = view;
    // A fee is never the first thing a member hears about a return, also when the job was off for weeks.
    const stage = (view.stage === "label_fee" || view.stage === "purchase") && !(await heardBefore(tx, box.id, at)) ? "overdue" : view.stage;
    if (stage === "remind" || stage === "overdue") {
      const kind = stage === "remind" ? "return_reminder" : "return_overdue";
      const queued = await queueEmail(tx, {
        kind, to: await emailOf(tx, box.memberId), memberId: box.memberId, at,
        dedupeKey: `${kind}:${box.id}`, data: { boxNumber: box.number, dueDay },
      });
      if (!queued) return "none";
      await audit(tx, { actorId: null, action: stage === "remind" ? "box.reminded" : "box.overdue", entity: "box", entityId: box.id, data: { box: box.number, dueDay } });
      return stage === "remind" ? "reminded" : "overdue";
    }
    if (stage === "label_fee") return (await openLabelFee(tx, box, at)) ? "label_fee" : "none";
    if (stage === "purchase") return (await openReplacementFees(tx, { id: null }, box, at)).opened > 0 ? "purchase" : "none";
    return "none";
  });
}
