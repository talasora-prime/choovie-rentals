import { lt } from "drizzle-orm";
import { db, type DbOrTx } from "@/db";
import { endedLogins, staffSecondSteps } from "@/db/schema";

const DAY = 86_400_000;

/** From now on nobody gets in with this login, also not with a copy of its cookie. `ends` is when the cookie expires, in seconds. */
export async function endLogin(id: string, ends: number): Promise<void> {
  await db().insert(endedLogins).values({ id, endsAt: new Date(ends * 1000) }).onConflictDoNothing();
}

/** For the daily job. An expired cookie is refused by itself; the extra day is for clocks that differ. */
export async function forgetEndedLogins(at: Date, database: DbOrTx = db()): Promise<void> {
  const before = new Date(at.getTime() - DAY);
  await database.delete(endedLogins).where(lt(endedLogins.endsAt, before));
  await database.delete(staffSecondSteps).where(lt(staffSecondSteps.endsAt, before));
}
