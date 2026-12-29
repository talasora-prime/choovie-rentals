// Moves the outbox: queued -> held on the preview site, queued -> sent or failed when EMAIL_DELIVERY is "live".
import { and, asc, eq, lte, sql } from "drizzle-orm";
import { db } from "@/db";
import { emailOutbox, passwordResetOutbox } from "@/db/schema";
import { audit } from "@/lib/audit";
import { confirmPath } from "@/lib/auth/confirm-email";
import { now } from "@/lib/clock";
import { appUrl, emailSender, type EmailSender } from "@/lib/email";
import { refusedRecipient } from "@/lib/email/recipient";
import type { Actor, Database } from "@/lib/staff/box-tx";
import { oneAtATime } from "@/lib/staff/one-at-a-time";
import { deliveryIsLive } from "./delivery";
import { renderEmail } from "./render";

export const MAX_ATTEMPTS = 5;
const BATCH = 200;
const RESET_LINK_LIFE_MS = 60 * 60_000;

export type MailCounts = { held: number; sent: number; retry: number; failed: number };
type Row = typeof emailOutbox.$inferSelect;

/** Answers null when another process is sending right now. */
export function sendQueuedEmails(database: Database = db()): Promise<MailCounts | null> {
  return oneAtATime("choovie:emails", async () => {
    const counts: MailCounts = { held: 0, sent: 0, retry: 0, failed: 0 };
    const at = now();
    if (!deliveryIsLive()) {
      const held = await database.update(emailOutbox).set({ status: "held" }).where(eq(emailOutbox.status, "queued")).returning({ id: emailOutbox.id });
      return { ...counts, held: held.length };
    }
    const sender = emailSender();
    // Try again after 10, 40, 90 and 160 minutes, counted from when the email was queued.
    const due = lte(emailOutbox.createdAt, sql`${at.toISOString()}::timestamptz - ${emailOutbox.attempts} * ${emailOutbox.attempts} * interval '10 minutes'`);
    const rows = await database.select().from(emailOutbox).where(and(eq(emailOutbox.status, "queued"), due)).orderBy(asc(emailOutbox.createdAt)).limit(BATCH);
    for (const row of rows) counts[await sendOne(row, sender, at, database)] += 1;
    return counts;
  });
}

async function sendOne(row: Row, sender: EmailSender | null, at: Date, database: Database): Promise<keyof MailCounts> {
  const save = (values: Partial<Row>) => database.update(emailOutbox).set(values).where(and(eq(emailOutbox.id, row.id), eq(emailOutbox.status, "queued")));
  const refused = refusedRecipient(row.toAddress);
  if (refused) {
    await save({ status: "held", lastError: refused });
    return "held";
  }
  if (!sender) {
    // Not the email's fault, so it costs no attempt.
    await save({ lastError: "No email provider is set up." });
    return "retry";
  }
  let secretUrl: string | undefined;
  if (row.kind === "password_reset") {
    const link = await resetLink(row, at, database);
    if ("done" in link) {
      await save(link.done === "sent" ? { status: "sent", sentAt: link.sentAt } : { status: "failed", lastError: link.why });
      return link.done;
    }
    secretUrl = link.url;
  }
  if ((row.kind === "welcome" || row.kind === "confirm_email") && row.memberId) {
    const origin = appUrl();
    if (origin) secretUrl = `${origin}${confirmPath(row.memberId, row.toAddress, at)}`;
  }
  const attempts = row.attempts + 1;
  await save({ attempts });
  let error: string;
  try {
    const result = await sender.send({ to: row.toAddress, ...renderEmail(row.kind, row.data as Record<string, unknown>, secretUrl) }, { idempotencyKey: `outbox/${row.id}` });
    if (result.ok) {
      await save({ status: "sent", sentAt: at, lastError: null });
      if (row.kind === "password_reset") await database.update(passwordResetOutbox).set({ sentAt: at }).where(eq(passwordResetOutbox.id, resetId(row)));
      return "sent";
    }
    error = result.error;
  } catch (thrown) {
    error = thrown instanceof Error ? thrown.name : "Unknown error";
  }
  const safe = error.replace(/token=[^\s&"']+/g, "token=[removed]").slice(0, 300);
  await save(attempts >= MAX_ATTEMPTS ? { status: "failed", lastError: safe } : { lastError: safe });
  return attempts >= MAX_ATTEMPTS ? "failed" : "retry";
}

const resetId = (row: Row) => String((row.data as { outboxId?: unknown }).outboxId ?? "00000000-0000-0000-0000-000000000000");

/** The link stays in its private table until this moment. */
async function resetLink(row: Row, at: Date, database: Database): Promise<{ url: string } | { done: "sent"; sentAt: Date } | { done: "failed"; why: string }> {
  const [reset] = await database.select().from(passwordResetOutbox).where(eq(passwordResetOutbox.id, resetId(row))).catch(() => []);
  const origin = appUrl();
  if (!reset || reset.userId !== row.memberId) return { done: "failed", why: "The reset request was not found." };
  if (reset.sentAt) return { done: "sent", sentAt: reset.sentAt };
  if (at.getTime() - reset.createdAt.getTime() > RESET_LINK_LIFE_MS) return { done: "failed", why: "The reset link expired before it could be sent." };
  if (!origin) return { done: "failed", why: "APP_URL is not set." };
  return { url: new URL(reset.resetPath, origin).toString() };
}

/** Staff put a failed email back in line. */
export async function sendAgain(actor: Actor, id: string, database: Database = db()): Promise<boolean> {
  return database.transaction(async (tx) => {
    const [row] = await tx.update(emailOutbox).set({ status: "queued", attempts: 0, lastError: null }).where(and(eq(emailOutbox.id, id), eq(emailOutbox.status, "failed"))).returning({ kind: emailOutbox.kind });
    if (row) await audit(tx, { actorId: actor.id, action: "email.sent_again", entity: "email", entityId: id, data: { kind: row.kind } });
    return Boolean(row);
  });
}
