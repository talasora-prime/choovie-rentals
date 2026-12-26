import { cookies } from "next/headers";
import { count, eq } from "drizzle-orm";
import { db } from "@/db";
import { queueItems } from "@/db/schema";
import { getSessionMember } from "@/lib/account/member";
import { getHeaderCartCount } from "@/lib/cart/service";

export type HeaderState = { signedIn: boolean; staff: boolean; name: string; queue: number; cart: number };
const VISITOR: HeaderState = { signedIn: false, staff: false, name: "", queue: 0, cart: 0 };

/** What the header knows about the reader. Without a session cookie it asks the database nothing. */
export async function readHeaderState(): Promise<HeaderState> {
  const jar = await cookies();
  if (!jar.getAll().some(({ name }) => name.includes("authjs.session-token"))) return VISITOR;
  try {
    const member = await getSessionMember();
    if (!member) return VISITOR;
    const [[queue], cart] = await Promise.all([
      db().select({ n: count() }).from(queueItems).where(eq(queueItems.userId, member.id)),
      getHeaderCartCount(member.id),
    ]);
    return { signedIn: true, staff: member.staff, name: member.name?.trim() || member.username, queue: queue?.n ?? 0, cart };
  } catch (error) {
    // The page itself may still work, so the header must not take it down.
    console.error(`Header state could not be read: ${error instanceof Error ? error.message : "unknown error"}`);
    return VISITOR;
  }
}
