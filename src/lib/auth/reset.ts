import { createHash, randomBytes } from "node:crypto";
import { and, eq, isNull, sql } from "drizzle-orm";
import { db, type Tx } from "@/db";
import { passwordResetOutbox, passwordResetTokens, users } from "@/db/schema";
import { now } from "@/lib/clock";
import { appUrl } from "@/lib/email";
import { queueEmail } from "@/lib/outbox";
import { passwordError } from "./identifiers";
import { allowResetFor, allowResetRequest, rememberHome } from "./limits";
import { hashPassword } from "./password";
import { findUserByIdentifier } from "./users";

export const RESET_TOKEN_TTL_MS = 60 * 60 * 1000;

/** The same words for every name, so the page never tells who has an account. */
export const RESET_REQUEST_MESSAGE = "If that account exists, we email a link to choose a new password. The link works for 60 minutes.";
export const RESET_LINK_DEAD = "This link has expired or was already used. Ask for a new one.";

const hashToken = (token: string) => createHash("sha256").update(token).digest("base64url");

const running = new Set<Promise<void>>();

/**
 * Ask for a reset link. Looking the account up happens in the background, so the answer takes equally long for
 * everybody. Give the promise to `after()`; it never rejects.
 */
export function requestPasswordReset(identifier: string, headers: Headers): Promise<void> {
  const work: Promise<void> = sendResetLink(identifier, headers)
    .catch((error: unknown) => console.error(`Password reset failed: ${error instanceof Error ? error.name : "unknown error"}`))
    .finally(() => running.delete(work));
  running.add(work);
  return work;
}

/** Tests only: wait until every request so far is done. */
export async function waitForResetDeliveries(): Promise<void> {
  while (running.size > 0) await Promise.all([...running]);
}

async function sendResetLink(identifier: string, headers: Headers): Promise<void> {
  if (!(await allowResetRequest(headers))) return;
  const user = await findUserByIdentifier(identifier);
  if (!user || !(await allowResetFor(user.id))) return;
  await storeResetLink(user);
}

/** A new link ends the older ones. The link itself goes only to password_reset_outbox, never to a response, a log or the email queue. */
export async function storeResetLink(user: { id: string; email: string }, token = randomBytes(32).toString("base64url")): Promise<void> {
  const at = now();
  await db().transaction(async (tx) => {
    await tx.update(passwordResetTokens).set({ usedAt: at }).where(and(eq(passwordResetTokens.userId, user.id), isNull(passwordResetTokens.usedAt)));
    await tx.insert(passwordResetTokens).values({ userId: user.id, tokenHash: hashToken(token), expiresAt: new Date(at.getTime() + RESET_TOKEN_TTL_MS) });
    const [row] = await tx
      .insert(passwordResetOutbox)
      .values({ userId: user.id, resetPath: `/my-account/reset?token=${encodeURIComponent(token)}` })
      .returning({ id: passwordResetOutbox.id });
    await queueEmail(tx, { kind: "password_reset", to: user.email, memberId: user.id, dedupeKey: `password_reset:${row!.id}`, data: { outboxId: row!.id }, at });
  });
}

const STAFF_LINK_TTL_MS = 3 * 24 * 60 * 60 * 1000;

/** A link for a new staff person, to choose a password. The admin who makes it passes it on, so it is shown once and stored only as a hash. Older links end. */
export async function makeStaffLink(tx: Tx, memberId: string): Promise<string> {
  const at = now();
  const token = randomBytes(32).toString("base64url");
  await tx.update(passwordResetTokens).set({ usedAt: at }).where(and(eq(passwordResetTokens.userId, memberId), isNull(passwordResetTokens.usedAt)));
  await tx.insert(passwordResetTokens).values({ userId: memberId, tokenHash: hashToken(token), expiresAt: new Date(at.getTime() + STAFF_LINK_TTL_MS) });
  return `${appUrl() ?? ""}/my-account/reset?token=${token}`;
}

/** So an old link says so before somebody types a new password. */
export async function resetLinkWorks(token: string): Promise<boolean> {
  if (!token) return false;
  const [row] = await db().select().from(passwordResetTokens).where(eq(passwordResetTokens.tokenHash, hashToken(token))).limit(1);
  return Boolean(row && !row.usedAt && row.expiresAt > now());
}

/** Set the new password, once per link, and log out every device. With the request headers, this place may log in right after. */
export async function completePasswordReset(token: string, newPassword: string, headers?: Headers): Promise<{ ok: true } | { ok: false; field?: "password"; error: string }> {
  const problem = passwordError(newPassword);
  if (problem) return { ok: false, field: "password", error: problem };
  if (!(await resetLinkWorks(token))) return { ok: false, error: RESET_LINK_DEAD };
  const passwordHash = await hashPassword(newPassword);
  const at = now();
  const member = await db().transaction(async (tx) => {
    const [used] = await tx
      .update(passwordResetTokens)
      .set({ usedAt: at })
      .where(and(eq(passwordResetTokens.tokenHash, hashToken(token)), isNull(passwordResetTokens.usedAt)))
      .returning({ userId: passwordResetTokens.userId });
    if (!used) return null;
    const [row] = await tx
      .update(users)
      .set({ passwordHash, sessionVersion: sql`${users.sessionVersion} + 1` })
      .where(eq(users.id, used.userId))
      .returning({ email: users.email, username: users.username });
    return row!;
  });
  if (!member) return { ok: false, error: RESET_LINK_DEAD };
  if (headers) await rememberHome(member, headers);
  return { ok: true };
}
