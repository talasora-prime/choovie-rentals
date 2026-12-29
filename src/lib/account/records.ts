import { desc, eq, and, ne } from "drizzle-orm";
import { db } from "@/db";
import { boxes, fees, payments } from "@/db/schema";

export type PaymentRecord = Pick<typeof payments.$inferSelect, "id" | "purpose" | "description" | "amountCents" | "refundedCents" | "status" | "createdAt">;
export type FeeRecord = Pick<typeof fees.$inferSelect, "id" | "kind" | "boxId" | "reason" | "amountCents" | "status" | "createdAt" | "notifiedAt" | "chargedAt"> & { boxNumber: number | null };

/** Payments that have an answer, newest first. One that is still open shows up when it is done. */
export async function listPayments(memberId: string): Promise<PaymentRecord[]> {
  return db()
    .select({ id: payments.id, purpose: payments.purpose, description: payments.description, amountCents: payments.amountCents, refundedCents: payments.refundedCents, status: payments.status, createdAt: payments.createdAt })
    .from(payments)
    .where(and(eq(payments.memberId, memberId), ne(payments.status, "started")))
    .orderBy(desc(payments.createdAt));
}

export async function listFees(memberId: string): Promise<FeeRecord[]> {
  return db()
    .select({
      id: fees.id, kind: fees.kind, boxId: fees.boxId, reason: fees.reason, amountCents: fees.amountCents, status: fees.status,
      createdAt: fees.createdAt, notifiedAt: fees.notifiedAt, chargedAt: fees.chargedAt, boxNumber: boxes.number,
    })
    .from(fees)
    .leftJoin(boxes, eq(boxes.id, fees.boxId))
    .where(eq(fees.memberId, memberId))
    .orderBy(desc(fees.createdAt));
}
