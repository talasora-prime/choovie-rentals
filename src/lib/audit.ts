import { auditLog } from "@/db/schema";
import type { db } from "@/db";

type Writer = Pick<ReturnType<typeof db>, "insert">;

/** Record a staff action or a job's change, in the same transaction. Leave out passwords, tokens and card data. */
export async function audit(
  tx: Writer,
  entry: { actorId: string | null; action: string; entity: string; entityId: string; data?: Record<string, unknown> },
): Promise<void> {
  await tx.insert(auditLog).values({ ...entry, data: entry.data ?? {} });
}
