import { desc, eq } from "drizzle-orm";
import { db } from "../../src/db";
import { passwordResetOutbox } from "../../src/db/schema";
import { waitForResetDeliveries } from "../../src/lib/auth/reset";

/** Delivery state of the latest outbox row, for tests. Not an HTTP route. */
export async function readLatestResetDelivery(userId: string) {
  // The route answers before the link is stored.
  await waitForResetDeliveries();
  const [row] = await db()
    .select({ sentAt: passwordResetOutbox.sentAt, attempts: passwordResetOutbox.attempts, lastError: passwordResetOutbox.lastError })
    .from(passwordResetOutbox)
    .where(eq(passwordResetOutbox.userId, userId))
    .orderBy(desc(passwordResetOutbox.createdAt))
    .limit(1);
  return row ?? null;
}

/** Latest private reset path for tests and the local browser check. Not an HTTP route. */
export async function readLatestResetPath(userId: string): Promise<string | null> {
  await waitForResetDeliveries();
  const [row] = await db()
    .select({ resetPath: passwordResetOutbox.resetPath })
    .from(passwordResetOutbox)
    .where(eq(passwordResetOutbox.userId, userId))
    .orderBy(desc(passwordResetOutbox.createdAt))
    .limit(1);
  return row?.resetPath ?? null;
}

