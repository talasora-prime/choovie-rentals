import { emailOutbox } from "@/db/schema";
import type { db } from "@/db";
import type { EmailKind } from "@/lib/rentals/types";

type Writer = Pick<ReturnType<typeof db>, "insert">;

/**
 * Queue one email in the same transaction as the change it reports. src/lib/mail renders it from `data` and decides
 * whether it may leave. The dedupe key makes a repeat a no-op. Returns false when it was already queued.
 */
export async function queueEmail(
  tx: Writer,
  email: { kind: EmailKind; to: string; memberId: string | null; dedupeKey: string; data?: Record<string, unknown>; at?: Date },
): Promise<boolean> {
  const rows = await tx
    .insert(emailOutbox)
    .values({
      kind: email.kind,
      toAddress: email.to,
      memberId: email.memberId,
      dedupeKey: email.dedupeKey,
      data: email.data ?? {},
      ...(email.at ? { createdAt: email.at } : {}),
    })
    .onConflictDoNothing({ target: emailOutbox.dedupeKey })
    .returning({ id: emailOutbox.id });
  return rows.length > 0;
}
