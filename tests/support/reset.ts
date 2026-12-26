import { desc, eq } from "drizzle-orm";
import { db } from "../../src/db";
import { passwordResetOutbox } from "../../src/db/schema";
import { waitForResetDeliveries } from "../../src/lib/auth/reset";

/** The newest reset link of a member, as the email would carry it. The page answers before the link is stored. */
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
