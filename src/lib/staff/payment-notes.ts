// What staff wrote on a payment, and the refunds they made (refunds.ts), so the next person sees it. No money moves here.
import { and, asc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { auditLog, payments, users } from "@/db/schema";
import { audit } from "@/lib/audit";
import { logSentence } from "./log-words";
import { change, isId, Refused, type Actor, type Database, type Done, type No } from "./box-tx";

export const NOTE_LIMIT = 300;
const NOTED = "payment.noted";
const noteOf = (data: unknown) => String((data as { note?: unknown } | null)?.note ?? "");

export function noteOnPayment(actor: Actor, input: { paymentId: string; note: string }, database: Database = db()): Promise<Done | No> {
  return change(database, async (tx) => {
    const [payment] = isId(input.paymentId) ? await tx.select().from(payments).where(eq(payments.id, input.paymentId)).for("update") : [];
    if (!payment) throw new Refused("This payment does not exist.");
    const note = input.note.trim();
    if (!note) throw new Refused("Write what was done.");
    if (note.length > NOTE_LIMIT) throw new Refused(`Use at most ${NOTE_LIMIT} characters.`);
    const before = await tx.select({ data: auditLog.data }).from(auditLog).where(and(eq(auditLog.entity, "payment"), eq(auditLog.entityId, payment.id), eq(auditLog.action, NOTED)));
    if (before.some(({ data }) => noteOf(data) === note)) return { ok: true, repeat: true, message: "This note is already there." };
    await audit(tx, { actorId: actor.id, action: NOTED, entity: "payment", entityId: payment.id, data: { payment: payment.description, amountCents: payment.amountCents, note } });
    return { ok: true, message: "Noted." };
  });
}

export type PaymentNote = { id: string; note: string; at: Date; who: string | null };

/** By payment id, oldest first. */
export async function readPaymentNotes(paymentIds: string[]): Promise<Map<string, PaymentNote[]>> {
  if (paymentIds.length === 0) return new Map();
  const rows = await db()
    .select({ id: auditLog.id, paymentId: auditLog.entityId, action: auditLog.action, data: auditLog.data, at: auditLog.at, name: users.name, username: users.username })
    .from(auditLog)
    .leftJoin(users, eq(users.id, auditLog.actorId))
    .where(and(eq(auditLog.entity, "payment"), inArray(auditLog.action, [NOTED, "payment.refunded", "payment.refund_seen"]), inArray(auditLog.entityId, paymentIds)))
    .orderBy(asc(auditLog.at));
  return new Map([...Map.groupBy(rows, (row) => row.paymentId)].map(([paymentId, list]) => [paymentId, list.map(({ id, action, data, at, name, username }) => ({ id, note: action === NOTED ? noteOf(data) : logSentence(action, { ...(data as object), payment: undefined }), at, who: name?.trim() || username }))]));
}
