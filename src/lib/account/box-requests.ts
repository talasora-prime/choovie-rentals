// What a member can ask about a box: "send order 1 without waiting" and "this disc arrived damaged".
import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { boxes, discIssues, rentalOrderLines, rentalOrders } from "@/db/schema";
import { audit } from "@/lib/audit";
import { now } from "@/lib/clock";
import { isUuid } from "@/lib/queue/discs";
import { lockMember } from "@/lib/rentals/lock";
import { cleanText } from "@/lib/text";

export type Asked = { ok: true } | { ok: false; error: string };
export const NOTE_LIMIT = 500;

const no = (error: string): Asked => ({ ok: false, error });

export async function reportDamagedDisc(memberId: string, lineId: string, note: string): Promise<Asked> {
  const text = cleanText(note);
  if (text.length > NOTE_LIMIT) return no(`Use at most ${NOTE_LIMIT} characters.`);
  if (!isUuid(lineId)) return no("We couldn't find that disc in your boxes.");
  return db().transaction(async (tx) => {
    await lockMember(tx, memberId);
    const [line] = await tx
      .select({ copyId: rentalOrderLines.copyId, checkedInAt: rentalOrderLines.checkedInAt, condition: rentalOrderLines.condition, status: boxes.status })
      .from(rentalOrderLines)
      .innerJoin(rentalOrders, eq(rentalOrders.id, rentalOrderLines.orderId))
      .innerJoin(boxes, eq(boxes.id, rentalOrders.boxId))
      .where(and(eq(rentalOrderLines.lineId, lineId), eq(rentalOrders.memberId, memberId)))
      .limit(1);
    if (!line) return no("We couldn't find that disc in your boxes.");
    if (line.checkedInAt || line.condition) return no("That disc is already back with us.");
    if (!["shipped", "delivered", "returning"].includes(line.status)) return no("You can report a disc once its box is on the way.");
    // A second report about the same disc changes nothing.
    await tx.insert(discIssues).values({ memberId, lineId, copyId: line.copyId, note: text, reportedAt: now() }).onConflictDoNothing({ target: discIssues.lineId });
    return { ok: true };
  });
}

export async function listDiscIssues(memberId: string) {
  return db()
    .select({ lineId: discIssues.lineId, status: discIssues.status, note: discIssues.note, reportedAt: discIssues.reportedAt })
    .from(discIssues)
    .where(eq(discIssues.memberId, memberId))
    .orderBy(desc(discIssues.reportedAt));
}

/** Send the first order alone. Staff decide. Asking twice is the same as once. */
export async function askForSingleOrder(memberId: string, boxId: string): Promise<Asked> {
  if (!isUuid(boxId)) return no("We couldn't find that box.");
  return db().transaction(async (tx) => {
    await lockMember(tx, memberId);
    const [box] = await tx.select().from(boxes).where(and(eq(boxes.id, boxId), eq(boxes.memberId, memberId))).limit(1);
    if (!box) return no("We couldn't find that box.");
    if (box.status !== "open") return no("This box is already being packed.");
    if (box.singleRequestedAt) return { ok: true };
    await tx.update(boxes).set({ singleRequestedAt: now() }).where(eq(boxes.id, boxId));
    await audit(tx, { actorId: memberId, action: "box.single_requested", entity: "box", entityId: boxId, data: { box: box.number } });
    return { ok: true };
  });
}
