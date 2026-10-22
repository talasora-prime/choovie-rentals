import { createHash, randomBytes } from "node:crypto";
import { and, desc, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import { passwordResetOutbox, passwordResetTokens, users } from "@/db/schema";
import { passwordError } from "./identifiers";
import { hashPassword } from "./password";
import { findUserByIdentifier } from "./users";

/** Reset links expire after 60 minutes. */
export const RESET_TOKEN_TTL_MS = 60 * 60 * 1000;

export const RESET_REQUEST_MESSAGE =
  "If an account matches that username or email, a reset link is stored for local testing. No email is sent.";

export const RESET_COMPLETE_FAILURE = "This reset link is invalid or expired.";

export function hashResetToken(rawToken: string): string {
  return createHash("sha256").update(rawToken).digest("base64url");
}

export type ResetFailure = "invalid" | "expired" | "used";

/**
 * Store a hashed reset token. Tests pass a known raw token. The HTTP route
 * does not, and the raw token is never written to the database or a response.
 */
export async function storeResetToken(
  userId: string,
  rawToken: string,
  options?: { expiresAt?: Date; usedAt?: Date | null },
): Promise<void> {
  const now = new Date();
  await db()
    .update(passwordResetTokens)
    .set({ usedAt: now })
    .where(and(eq(passwordResetTokens.userId, userId), isNull(passwordResetTokens.usedAt)));
  await db().insert(passwordResetTokens).values({
    userId,
    tokenHash: hashResetToken(rawToken),
    expiresAt: options?.expiresAt ?? new Date(now.getTime() + RESET_TOKEN_TTL_MS),
    usedAt: options?.usedAt ?? null,
  });
}

/**
 * Records the usable reset path in a private outbox. Callers must not put that
 * path in an HTTP response or a log line.
 */
export async function deliverResetLink(userId: string, rawToken: string): Promise<void> {
  const resetPath = `/my-account/reset?token=${encodeURIComponent(rawToken)}`;
  await db().insert(passwordResetOutbox).values({ userId, resetPath });
}

/** Latest private reset path for tests and the local browser check. Not an HTTP route. */
export async function readLatestResetPath(userId: string): Promise<string | null> {
  const [row] = await db()
    .select({ resetPath: passwordResetOutbox.resetPath })
    .from(passwordResetOutbox)
    .where(eq(passwordResetOutbox.userId, userId))
    .orderBy(desc(passwordResetOutbox.createdAt))
    .limit(1);
  return row?.resetPath ?? null;
}

/** Always accepts. Does not report whether the identifier matches an account. */
export async function requestPasswordReset(identifier: string): Promise<{ accepted: true }> {
  const user = await findUserByIdentifier(identifier);
  if (user) {
    const rawToken = randomBytes(32).toString("base64url");
    await storeResetToken(user.id, rawToken);
    await deliverResetLink(user.id, rawToken);
  } else {
    hashResetToken(randomBytes(32).toString("base64url"));
  }
  return { accepted: true };
}

export async function completePasswordReset(
  rawToken: string,
  newPassword: string,
): Promise<{ ok: true } | { ok: false; reason: ResetFailure; error: string }> {
  const passwordProblem = passwordError(newPassword);
  if (passwordProblem) return { ok: false, reason: "invalid", error: passwordProblem };
  if (!rawToken) return { ok: false, reason: "invalid", error: RESET_COMPLETE_FAILURE };

  const tokenHash = hashResetToken(rawToken);
  const [row] = await db()
    .select()
    .from(passwordResetTokens)
    .where(eq(passwordResetTokens.tokenHash, tokenHash))
    .limit(1);
  if (!row) return { ok: false, reason: "invalid", error: RESET_COMPLETE_FAILURE };
  if (row.usedAt) return { ok: false, reason: "used", error: RESET_COMPLETE_FAILURE };
  if (row.expiresAt.getTime() <= Date.now()) return { ok: false, reason: "expired", error: RESET_COMPLETE_FAILURE };

  const now = new Date();
  const passwordHash = await hashPassword(newPassword);
  const claimed = await db().transaction(async (tx) => {
    const [token] = await tx
      .update(passwordResetTokens)
      .set({ usedAt: now })
      .where(and(eq(passwordResetTokens.id, row.id), isNull(passwordResetTokens.usedAt)))
      .returning({ id: passwordResetTokens.id });
    if (!token) return false;
    await tx.update(users).set({ passwordHash }).where(eq(users.id, row.userId));
    await tx
      .update(passwordResetTokens)
      .set({ usedAt: now })
      .where(and(eq(passwordResetTokens.userId, row.userId), isNull(passwordResetTokens.usedAt)));
    return true;
  });
  if (!claimed) return { ok: false, reason: "used", error: RESET_COMPLETE_FAILURE };
  return { ok: true };
}
