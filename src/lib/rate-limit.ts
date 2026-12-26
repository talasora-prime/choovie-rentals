// Counts tries in the rate_limits table, so limits survive a restart and a deploy.
//   const { allowed, retryAfterSeconds } = await rateLimit({ key: `login:${clientKey(request)}`, limit: 10, windowSeconds: 900 });
import { createHash } from "node:crypto";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { rateLimits } from "@/db/schema";
import { now } from "@/lib/clock";

export type RateLimit = { key: string; limit: number; windowSeconds: number };
export type RateLimitResult = { allowed: boolean; remaining: number; retryAfterSeconds: number };

const CLEAN_EVERY_MS = 10 * 60_000;
let cleanedAt = 0;

/** Counts one try. `limit` tries are allowed in a window that starts with the first one. Refused tries don't make the wait longer. */
export async function rateLimit({ key, limit, windowSeconds }: RateLimit): Promise<RateLimitResult> {
  const at = now();
  const isoNow = sql`${at.toISOString()}::timestamptz`;
  const resetAt = new Date(at.getTime() + windowSeconds * 1000);
  const over = sql`${rateLimits.resetAt} <= ${isoNow}`;
  // One statement, so two tries at the same moment can never both take the last place.
  const [row] = await db()
    .insert(rateLimits)
    .values({ key: storedKey(key), count: 1, resetAt })
    .onConflictDoUpdate({
      target: rateLimits.key,
      set: {
        count: sql`case when ${over} then 1 else least(${rateLimits.count}, 1000000) + 1 end`,
        resetAt: sql`case when ${over} then excluded.reset_at else ${rateLimits.resetAt} end`,
      },
    })
    .returning({ count: rateLimits.count, resetAt: rateLimits.resetAt });
  await cleanOldRows(at);
  const allowed = row!.count <= limit;
  return {
    allowed,
    remaining: Math.max(0, limit - row!.count),
    retryAfterSeconds: allowed ? 0 : Math.max(1, Math.ceil((row!.resetAt.getTime() - at.getTime()) / 1000)),
  };
}

/** Forget the tries, for example after a correct password. */
export async function clearRateLimit(key: string): Promise<void> {
  await db().delete(rateLimits).where(sql`${rateLimits.key} = ${storedKey(key)}`);
}

/** This try doesn't count after all. */
export async function giveBack(key: string): Promise<void> {
  await db().update(rateLimits).set({ count: sql`greatest(${rateLimits.count} - 1, 0)` }).where(sql`${rateLimits.key} = ${storedKey(key)}`);
}

/** Note something for a while, in the same table: no count, only "this is so until then". Noting it again starts the time again. */
export async function remember(key: string, windowSeconds: number): Promise<void> {
  const resetAt = new Date(now().getTime() + windowSeconds * 1000);
  await db().insert(rateLimits).values({ key: storedKey(key), count: 1, resetAt }).onConflictDoUpdate({ target: rateLimits.key, set: { resetAt } });
}

export async function isRemembered(key: string): Promise<boolean> {
  const [row] = await db().select({ resetAt: rateLimits.resetAt }).from(rateLimits).where(sql`${rateLimits.key} = ${storedKey(key)}`);
  return Boolean(row && row.resetAt > now());
}

/** Keys can hold what a visitor typed. Long ones are shortened to a hash, because an index row has a size limit. */
function storedKey(key: string): string {
  return key.length <= 200 ? key : `${key.slice(0, 40)}:${createHash("sha256").update(key).digest("hex")}`;
}

async function cleanOldRows(at: Date): Promise<void> {
  if (Math.abs(at.getTime() - cleanedAt) < CLEAN_EVERY_MS) return;
  cleanedAt = at.getTime();
  // "skip locked": never wait for a row that is being counted right now.
  await db().execute(sql`delete from rate_limits where key in
    (select key from rate_limits where reset_at <= ${at.toISOString()}::timestamptz limit 5000 for update skip locked)`);
}
