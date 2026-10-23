import { createHash, randomBytes } from "node:crypto";
import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { passwordResetOutbox, passwordResetTokens, users } from "@/db/schema";
import { appUrl, emailSender } from "@/lib/email/resend";
import { passwordResetEmail } from "@/lib/email/password-reset-template";
import { passwordError } from "./identifiers";
import { allowResetRequest } from "./rate-limit";
import { hashPassword } from "./password";
import { findUserByIdentifier } from "./users";

/** Reset links expire after 60 minutes. */
export const RESET_TOKEN_TTL_MS = 60 * 60 * 1000;

export const RESET_REQUEST_MESSAGE =
  "If an account matches that username or email, we will email a reset link to the address on file. The link expires in 60 minutes.";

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
 * Records the usable reset path in a private outbox, then emails it when a
 * sender is configured (RESEND_API_KEY + EMAIL_FROM + APP_URL). Without one,
 * the row stays unsent and nothing is emailed (local testing behaviour).
 * Callers must not put that path in an HTTP response or a log line.
 * Never throws for a send failure: the result is recorded on the outbox row.
 */
export async function deliverResetLink(userId: string, rawToken: string, email?: string | null): Promise<void> {
  const resetPath = `/my-account/reset?token=${encodeURIComponent(rawToken)}`;
  const [row] = await db()
    .insert(passwordResetOutbox)
    .values({ userId, resetPath })
    .returning({ id: passwordResetOutbox.id });

  const sender = emailSender();
  if (!sender || !email || !row) return;
  const origin = appUrl();
  if (!origin) {
    await recordDeliveryFailure(row.id, "APP_URL is not set or invalid");
    return;
  }

  try {
    const message = passwordResetEmail(new URL(resetPath, origin).toString(), RESET_TOKEN_TTL_MS / 60_000);
    const result = await sender.send({ to: email, ...message, idempotencyKey: `password-reset/${row.id}` });
    if (result.ok) {
      await db()
        .update(passwordResetOutbox)
        .set({ sentAt: new Date(), attempts: sql`${passwordResetOutbox.attempts} + 1`, lastError: null })
        .where(eq(passwordResetOutbox.id, row.id));
    } else {
      await recordDeliveryFailure(row.id, result.error);
    }
  } catch (err) {
    await recordDeliveryFailure(row.id, err instanceof Error ? `${err.name}: ${err.message}` : "Unknown send error");
  }
}

async function recordDeliveryFailure(outboxId: string, error: string): Promise<void> {
  // Provider errors do not include our token, but strip anything that looks like one to be safe.
  const safe = error.replace(/token=[^\s&"']+/g, "token=[redacted]").slice(0, 500);
  console.error(`Password reset email failed for outbox ${outboxId}: ${safe}`);
  try {
    await db()
      .update(passwordResetOutbox)
      .set({ attempts: sql`${passwordResetOutbox.attempts} + 1`, lastError: safe })
      .where(eq(passwordResetOutbox.id, outboxId));
  } catch {
    // Keep the request response generic even if bookkeeping fails.
  }
}

/** Delivery state of the latest outbox row, for tests. Not an HTTP route. */
export async function readLatestResetDelivery(userId: string) {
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
  const [row] = await db()
    .select({ resetPath: passwordResetOutbox.resetPath })
    .from(passwordResetOutbox)
    .where(eq(passwordResetOutbox.userId, userId))
    .orderBy(desc(passwordResetOutbox.createdAt))
    .limit(1);
  return row?.resetPath ?? null;
}

const pendingDeliveries = new Set<Promise<void>>();

/** Tests only: wait until every reset email started so far has been sent or recorded. */
export async function waitForResetDeliveries(): Promise<void> {
  while (pendingDeliveries.size > 0) await Promise.all([...pendingDeliveries]);
}

/**
 * Always accepts. Does not report whether the identifier matches an account.
 * The token is stored before returning; the outbox insert and email send run in
 * the background and are returned as `delivery` (never rejects) so the route can
 * hand it to `after()` and known accounts do not respond slower than unknown ones.
 */
export async function requestPasswordReset(
  identifier: string,
  options?: { ip?: string | null },
): Promise<{ accepted: true; delivery: Promise<void> | null }> {
  const user = await findUserByIdentifier(identifier);
  if (!allowResetRequest(identifier, options?.ip ?? null, Date.now(), user?.id ?? null)) {
    return { accepted: true, delivery: null };
  }
  if (!user) {
    hashResetToken(randomBytes(32).toString("base64url"));
    return { accepted: true, delivery: null };
  }
  const rawToken = randomBytes(32).toString("base64url");
  await storeResetToken(user.id, rawToken);
  const delivery: Promise<void> = deliverResetLink(user.id, rawToken, user.email)
    .catch((err: unknown) => {
      console.error(`Password reset delivery failed: ${err instanceof Error ? err.name : "Unknown error"}`);
    })
    .finally(() => {
      pendingDeliveries.delete(delivery);
    });
  pendingDeliveries.add(delivery);
  return { accepted: true, delivery };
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
