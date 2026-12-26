import { sql } from "drizzle-orm";
import type { Tx } from "@/db";

/** One change at a time per member. Every write to a queue, cart, plan, order or open box takes this lock first. */
export async function lockMember(tx: Tx, memberId: string): Promise<void> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${memberId}), 0)`);
}
