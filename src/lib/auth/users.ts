import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { now } from "@/lib/clock";
import { queueEmail } from "@/lib/outbox";
import { cleanText } from "@/lib/text";
import { emailError, isEmailIdentifier, normalizeEmail, normalizeUsername, passwordError, usernameFromEmail, usernameWithSuffix } from "./identifiers";
import { allowRegister } from "./limits";
import { hashPassword, verifyPassword } from "./password";
import { brokenUniqueRule } from "./unique";

export type MemberRecord = typeof users.$inferSelect;

export const EMAIL_TAKEN = "That email already has an account. Log in, or reset your password.";
export const NAME_LIMIT = 80;

// Checked when nobody has that name, so a wrong name takes as long as a wrong password. Made when the server starts.
const nobodysHash = hashPassword("nobody has this password");

export async function findUserByIdentifier(identifier: string): Promise<MemberRecord | null> {
  const name = cleanText(identifier);
  if (!name) return null;
  const match = isEmailIdentifier(name) ? eq(users.email, normalizeEmail(name)) : sql`lower(${users.username}) = ${normalizeUsername(name).toLowerCase()}`;
  const [row] = await db().select().from(users).where(match).limit(1);
  return row ?? null;
}

/** Check the password. An unknown name and a wrong password both give null, after the same work. */
export async function authenticate(identifier: string, password: string): Promise<MemberRecord | null> {
  const user = await findUserByIdentifier(identifier);
  const matches = await verifyPassword(password.slice(0, 1000), user?.passwordHash ?? (await nobodysHash));
  return user?.passwordHash && matches ? user : null;
}

export type RegisterInput = { email: string; password: string; displayName?: string };
export type RegisterResult = { ok: true; memberId: string } | { ok: false; error: string; field?: "email" | "password" | "displayName" };

/** A new member. The login name comes from the email address. Pass the request headers for the limit per visitor. */
export async function registerMember(input: RegisterInput, headers?: Headers): Promise<RegisterResult> {
  const email = normalizeEmail(input.email);
  const name = cleanText(input.displayName);
  const emailProblem = emailError(email);
  if (emailProblem) return { ok: false, error: emailProblem, field: "email" };
  const passwordProblem = passwordError(input.password);
  if (passwordProblem) return { ok: false, error: passwordProblem, field: "password" };
  if (name.length > NAME_LIMIT) return { ok: false, error: `Use at most ${NAME_LIMIT} characters for your name.`, field: "displayName" };
  if (headers && !(await allowRegister(headers))) return { ok: false, error: "Too many new accounts from here. Wait an hour, then try again." };

  const passwordHash = await hashPassword(input.password);
  const base = usernameFromEmail(email);
  for (let attempt = 0; attempt < 32; attempt += 1) {
    try {
      const memberId = await insertMember({ email, username: usernameWithSuffix(base, attempt), passwordHash, name: name || null });
      return { ok: true, memberId };
    } catch (error) {
      const rule = brokenUniqueRule(error);
      if (rule === null) throw error;
      if (rule.includes("email")) return { ok: false, error: EMAIL_TAKEN, field: "email" };
    }
  }
  return { ok: false, error: "We couldn't make that account. Try again." };
}

function insertMember(values: { email: string; username: string; passwordHash: string; name: string | null }): Promise<string> {
  return db().transaction(async (tx) => {
    const [row] = await tx.insert(users).values(values).returning({ id: users.id });
    const memberId = row!.id;
    await queueEmail(tx, { kind: "welcome", to: values.email, memberId, dedupeKey: `welcome:${memberId}`, data: { name: values.name ?? values.username }, at: now() });
    return memberId;
  });
}
