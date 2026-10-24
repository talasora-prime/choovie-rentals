import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { emailError, normalizeEmail, normalizeUsername, passwordError, usernameError } from "@/lib/auth/identifiers";
import { hashPassword, verifyPassword } from "@/lib/auth/password";
import { sensitiveAccountChange } from "@/lib/account/credential-change";

const DUPLICATE = "An account with that email or username already exists.";

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function isUniqueViolation(error: unknown): boolean {
  const seen = new Set<unknown>();
  let current: unknown = error;
  while (current && typeof current === "object" && !seen.has(current)) {
    seen.add(current);
    if ("code" in current && (current as { code?: string }).code === "23505") return true;
    current = "cause" in current ? (current as { cause?: unknown }).cause : undefined;
  }
  return false;
}

export async function updateAccountDetails(
  memberId: string,
  body: unknown,
): Promise<{ ok: true; message: string } | { ok: false; error: string; field?: "email" | "username" | "currentPassword" | "newPassword" | "confirmPassword" }> {
  if (!body || typeof body !== "object") return { ok: false, error: "Enter the account details." };
  const record = body as Record<string, unknown>;
  if ("userId" in record || "memberId" in record) return { ok: false, error: "The member is taken from the session." };

  const [member] = await db().select().from(users).where(eq(users.id, memberId)).limit(1);
  if (!member?.passwordHash) return { ok: false, error: "Sign in to continue." };

  const email = text(record.email) || member.email;
  const username = text(record.username) || member.username;
  const displayName = text(record.displayName);
  const newPassword = typeof record.newPassword === "string" ? record.newPassword : "";
  const confirmPassword = typeof record.confirmPassword === "string" ? record.confirmPassword : "";
  const currentPassword = typeof record.currentPassword === "string" ? record.currentPassword : "";

  const emailProblem = emailError(email);
  if (emailProblem) return { ok: false, error: emailProblem, field: "email" };
  const usernameProblem = usernameError(username);
  if (usernameProblem) return { ok: false, error: usernameProblem, field: "username" };
  if (displayName.length > 80) return { ok: false, error: "Use a shorter display name." };

  const passwordChange = newPassword.length > 0 || confirmPassword.length > 0;
  if (passwordChange) {
    if (newPassword !== confirmPassword) {
      return { ok: false, error: "Enter the same new password in both fields.", field: "confirmPassword" };
    }
    const passwordProblem = passwordError(newPassword);
    if (passwordProblem) return { ok: false, error: passwordProblem, field: "newPassword" };
  }

  const needsCurrentPassword = sensitiveAccountChange({
    email,
    storedEmail: member.email,
    newPassword,
    confirmPassword,
  });
  if (needsCurrentPassword || currentPassword.length > 0) {
    if (!currentPassword) return { ok: false, error: "Enter your current password.", field: "currentPassword" };
    if (!(await verifyPassword(currentPassword, member.passwordHash))) {
      return { ok: false, error: "The current password does not match.", field: "currentPassword" };
    }
  }

  const [taken] = await db()
    .select({ id: users.id })
    .from(users)
    .where(sql`${users.id} <> ${memberId} and (lower(${users.email}) = ${normalizeEmail(email)} or lower(${users.username}) = ${normalizeUsername(username).toLowerCase()})`)
    .limit(1);
  if (taken) return { ok: false, error: DUPLICATE };

  try {
    await db()
      .update(users)
      .set({
        email: normalizeEmail(email),
        username: normalizeUsername(username),
        name: displayName || null,
        ...(passwordChange ? { passwordHash: await hashPassword(newPassword) } : {}),
      })
      .where(eq(users.id, memberId));
  } catch (error) {
    if (isUniqueViolation(error)) return { ok: false, error: DUPLICATE };
    throw error;
  }
  return { ok: true, message: "Account details saved." };
}
