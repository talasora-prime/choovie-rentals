// Shared by the staff actions and the scheduled jobs: transactions, refusals, and the discs inside a box.
// Lock order everywhere: member (advisory), box, copy or line, fee. The box lock guards its lines and replacements.
import { and, asc, desc, eq, inArray, isNull, ne, sql } from "drizzle-orm";
import { db, type Tx } from "@/db";
import { boxes, discCopies, discIssues, discs, rentalOrderLines, rentalOrders, users } from "@/db/schema";
import { clearCatalogCache } from "@/lib/catalog/cache";
import type { DiscFormat } from "@/lib/catalog/types";
import { queueEmail } from "@/lib/outbox";
import type { BoxStatus, CopyStatus, DiscCondition } from "@/lib/rentals/types";

export type Database = ReturnType<typeof db>;
export type Box = typeof boxes.$inferSelect;

/** Who does it. Null for the scheduled jobs. */
export type Actor = { id: string | null };

export type Done = {
  ok: true;
  message: string;
  /** The same thing was done before, so nothing changed. */
  repeat?: boolean;
};
export type No = { ok: false; message: string };

/** A rule says no. The message is shown to staff, and the transaction is rolled back. */
export class Refused extends Error {}

/** Run a change in one transaction. A Refused becomes a plain answer, everything else is a real error. Visitors see titles and stock as they are now. */
export async function change<T extends Done>(database: Database, work: (tx: Tx) => Promise<T>): Promise<T | No> {
  try {
    const done = await database.transaction(work);
    clearCatalogCache();
    return done;
  } catch (error) {
    if (error instanceof Refused) return { ok: false, message: error.message };
    throw error;
  }
}

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export const isId = (value: unknown): value is string => typeof value === "string" && UUID.test(value);

export async function lockBox(tx: Tx, boxId: string): Promise<Box> {
  const [box] = isId(boxId) ? await tx.select().from(boxes).where(eq(boxes.id, boxId)).for("update") : [];
  if (!box) throw new Refused("This box does not exist.");
  return box;
}

export async function emailOf(tx: Pick<Tx, "select">, memberId: string): Promise<string> {
  const [row] = await tx.select({ email: users.email }).from(users).where(eq(users.id, memberId));
  if (!row) throw new Error("The box has no member.");
  return row.email;
}

/** One disc in a box: an ordered disc, or a free replacement that travels along. */
export type BoxItem = {
  kind: "order" | "replacement";
  /** Order line id, or the id of the reported issue. */
  id: string;
  slot: number | null;
  discId: string | null;
  name: string;
  format: DiscFormat;
  copyId: string | null;
  code: string | null;
  copyStatus: CopyStatus | null;
  packed: boolean;
  /** Checked in, lost or purchased. */
  settled: boolean;
  condition: DiscCondition | null;
  checkedInAt: Date | null;
  replacementCents: number | null;
};

export async function boxItems(tx: Pick<Tx, "select">, boxId: string): Promise<BoxItem[]> {
  const ordered = await tx
    .select({ line: rentalOrderLines, slot: rentalOrders.slot, code: discCopies.code, copyStatus: discCopies.status, discId: discs.id, cost: discs.replacementCents })
    .from(rentalOrders)
    .innerJoin(rentalOrderLines, eq(rentalOrderLines.orderId, rentalOrders.id))
    .leftJoin(discCopies, eq(discCopies.id, rentalOrderLines.copyId))
    .leftJoin(discs, sql`${discs.id} = coalesce(${rentalOrderLines.discId}, ${discCopies.discId})`)
    .where(and(eq(rentalOrders.boxId, boxId), eq(rentalOrders.status, "placed")))
    .orderBy(asc(rentalOrders.slot), asc(rentalOrderLines.title), asc(rentalOrderLines.lineId));
  const replacements = await tx
    .select({ issue: discIssues, name: rentalOrderLines.title, format: rentalOrderLines.format, code: discCopies.code, copyStatus: discCopies.status, discId: discs.id, cost: discs.replacementCents })
    .from(discIssues)
    .innerJoin(rentalOrderLines, eq(rentalOrderLines.lineId, discIssues.lineId))
    .innerJoin(discCopies, eq(discCopies.id, discIssues.replacementCopyId))
    .innerJoin(discs, eq(discs.id, discCopies.discId))
    .where(eq(discIssues.replacementBoxId, boxId))
    .orderBy(asc(rentalOrderLines.title), asc(discIssues.id));
  return [
    ...ordered.map(({ line, slot, code, copyStatus, discId, cost }): BoxItem => ({
      kind: "order", id: line.lineId, slot, discId, name: line.title, format: line.format, copyId: line.copyId, code, copyStatus,
      packed: line.packedAt !== null, settled: line.condition !== null, condition: line.condition, checkedInAt: line.checkedInAt, replacementCents: cost,
    })),
    ...replacements.map(({ issue, name, format, code, copyStatus, discId, cost }): BoxItem => ({
      kind: "replacement", id: issue.id, slot: null, discId, name, format, copyId: issue.replacementCopyId, code, copyStatus,
      packed: true, settled: issue.status === "closed", condition: issue.status === "closed" ? conditionOfCopy(copyStatus) : null, checkedInAt: null, replacementCents: cost,
    })),
  ];
}

/** disc_issues keeps no condition of its own, so read it from what the check-in did to the copy. */
function conditionOfCopy(status: CopyStatus | null): DiscCondition {
  if (status === "sold") return "purchased";
  if (status === "lost") return "lost";
  return status === "damaged" ? "damaged" : "ok";
}

export type ReplacementDue = { issueId: string; discId: string; name: string; format: DiscFormat; available: number };

/** Discs the member reported as damaged and that still need a free replacement. */
export async function replacementsDue(tx: Pick<Tx, "select">, memberId: string): Promise<ReplacementDue[]> {
  const rows = await tx
    .select({
      issueId: discIssues.id,
      discId: discs.id,
      name: rentalOrderLines.title,
      format: rentalOrderLines.format,
      available: sql<number>`(select count(*) from ${discCopies} c where c.disc_id = ${discs.id} and c.status = 'available')`.mapWith(Number),
    })
    .from(discIssues)
    .innerJoin(rentalOrderLines, eq(rentalOrderLines.lineId, discIssues.lineId))
    .leftJoin(discCopies, eq(discCopies.id, rentalOrderLines.copyId))
    .innerJoin(discs, sql`${discs.id} = coalesce(${rentalOrderLines.discId}, ${discCopies.discId})`)
    .where(and(eq(discIssues.memberId, memberId), eq(discIssues.status, "open")))
    .orderBy(asc(discIssues.reportedAt));
  return rows;
}

export const emailDiscs = (items: Pick<BoxItem, "name" | "format">[]) => items.map(({ name, format }) => ({ name, format }));

const CLOSABLE: BoxStatus[] = ["shipped", "delivered", "returning"];

/** Close the box when no disc is out any more, and tell the member which discs came back. */
export async function closeBoxIfDone(tx: Tx, box: Box, at: Date): Promise<boolean> {
  if (!CLOSABLE.includes(box.status)) return false;
  const items = await boxItems(tx, box.id);
  if (items.some((item) => !item.settled)) return false;
  await tx.update(boxes).set({ status: "closed", closedAt: at }).where(eq(boxes.id, box.id));
  const back = items.filter((item) => item.condition !== "lost" && item.condition !== "purchased");
  if (back.length > 0) {
    await queueEmail(tx, {
      kind: "items_returned", to: await emailOf(tx, box.memberId), memberId: box.memberId, at,
      dedupeKey: `items_returned:${box.id}`, data: { boxNumber: box.number, discs: emailDiscs(back) },
    });
  }
  return true;
}

export async function setCopyStatus(tx: Tx, copyIds: string[], status: CopyStatus, at: Date): Promise<void> {
  if (copyIds.length) await tx.update(discCopies).set({ status, updatedAt: at }).where(inArray(discCopies.id, copyIds));
}

export type Holder = { boxId: string; number: number; status: BoxStatus; /** The order line or the replacement issue. */ id: string };

/** The boxes a copy is promised to, packed in or out with, newest first. More than one means that two members wait for the same disc. */
export async function holdersOf(tx: Pick<Tx, "select">, copyId: string): Promise<Holder[]> {
  const live = ne(boxes.status, "closed");
  const box = { boxId: boxes.id, number: boxes.number, status: boxes.status };
  const ordered = await tx
    .select({ ...box, id: rentalOrderLines.lineId })
    .from(rentalOrderLines)
    .innerJoin(rentalOrders, eq(rentalOrders.id, rentalOrderLines.orderId))
    .innerJoin(boxes, eq(boxes.id, rentalOrders.boxId))
    .where(and(eq(rentalOrderLines.copyId, copyId), isNull(rentalOrderLines.condition), eq(rentalOrders.status, "placed"), live))
    .orderBy(desc(boxes.openedAt));
  const extra = await tx
    .select({ ...box, id: discIssues.id })
    .from(discIssues)
    .innerJoin(boxes, eq(boxes.id, discIssues.replacementBoxId))
    .where(and(eq(discIssues.replacementCopyId, copyId), eq(discIssues.status, "replacing"), live));
  return [...ordered, ...extra];
}

/** Back on the shelf, unless another box still needs the copy. Call it after the old line lets go of it. */
export async function freeCopies(tx: Tx, copyIds: string[], at: Date): Promise<void> {
  for (const id of copyIds) if ((await holdersOf(tx, id)).length === 0) await setCopyStatus(tx, [id], "available", at);
}
