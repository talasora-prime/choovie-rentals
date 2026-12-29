import { and, eq, isNull, ne, sql } from "drizzle-orm";
import { db, type Tx } from "@/db";
import { passwordResetTokens, users } from "@/db/schema";
import { now } from "@/lib/clock";
import { cleanText } from "@/lib/text";
import { queueConfirmLink } from "@/lib/auth/confirm-email";
import { emailError, normalizeEmail, passwordError } from "@/lib/auth/identifiers";
import { allowPasswordCheck, TOO_MANY } from "@/lib/auth/limits";
import { logIn } from "@/lib/auth/login";
import { hashPassword, verifyPassword } from "@/lib/auth/password";
import { brokenUniqueRule } from "@/lib/auth/unique";
import { NAME_LIMIT } from "@/lib/auth/users";
import { readSession } from "./member";

type Field = "displayName" | "email" | "currentPassword" | "newPassword";
export type DetailsResult = { ok: true } | { ok: false; field?: Field; error: string };

const no = (error: string, field?: Field): DetailsResult => ({ ok: false, error, ...(field ? { field } : {}) });

export async function saveName(memberId: string, name: string): Promise<DetailsResult> {
  const clean = cleanText(name);
  if (clean.length > NAME_LIMIT) return no(`Use at most ${NAME_LIMIT} characters for your name.`, "displayName");
  await db().update(users).set({ name: clean || null }).where(eq(users.id, memberId));
  return { ok: true };
}

export async function changeEmail(memberId: string, input: { email: string; currentPassword: string }): Promise<DetailsResult> {
  const problem = emailError(input.email);
  if (problem) return no(problem, "email");
  const refused = await checkPassword(memberId, input.currentPassword);
  if (refused) return refused;
  try {
    await db().transaction(async (tx) => {
      const email = normalizeEmail(input.email);
      const moved = await tx.update(users).set({ email, emailConfirmedAt: null }).where(and(eq(users.id, memberId), ne(users.email, email))).returning({ id: users.id });
      if (moved.length) await queueConfirmLink(tx, memberId, email);
      await endResetLinks(tx, memberId);
    });
  } catch (error) {
    if (brokenUniqueRule(error) === null) throw error;
    return no("Another account uses that email address.", "email");
  }
  return { ok: true };
}

/** Logs out every other device. This one gets a new session. */
export async function changePassword(memberId: string, input: { currentPassword: string; newPassword: string }): Promise<DetailsResult> {
  const problem = passwordError(input.newPassword);
  if (problem) return no(problem, "newPassword");
  const refused = await checkPassword(memberId, input.currentPassword);
  if (refused) return refused;
  const session = await readSession();
  const passwordHash = await hashPassword(input.newPassword);
  const member = await db().transaction(async (tx) => {
    await endResetLinks(tx, memberId);
    const [row] = await tx.update(users).set({ passwordHash, sessionVersion: sql`${users.sessionVersion} + 1` }).where(eq(users.id, memberId)).returning({ email: users.email });
    return row;
  });
  if (session) await logIn({ identifier: member!.email, password: input.newPassword, remember: session.user.remember });
  return { ok: true };
}

/** A reset link that somebody else asked for must not undo this change. */
async function endResetLinks(tx: Tx, memberId: string): Promise<void> {
  await tx.update(passwordResetTokens).set({ usedAt: now() }).where(and(eq(passwordResetTokens.userId, memberId), isNull(passwordResetTokens.usedAt)));
}

async function checkPassword(memberId: string, password: string): Promise<DetailsResult | null> {
  if (!password) return no("Enter your current password.", "currentPassword");
  if (!(await allowPasswordCheck(memberId))) return no(TOO_MANY, "currentPassword");
  const [member] = await db().select({ hash: users.passwordHash }).from(users).where(eq(users.id, memberId)).limit(1);
  return member?.hash && (await verifyPassword(password.slice(0, 1000), member.hash)) ? null : no("That isn't your current password. Try again.", "currentPassword");
}
