import { randomInt } from "node:crypto";
import { open } from "node:fs/promises";
import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { audit } from "@/lib/audit";
import { emailError, normalizeEmail, usernameFromEmail, usernameWithSuffix } from "@/lib/auth/identifiers";
import { hashPassword } from "@/lib/auth/password";
import { forgetTwoStep } from "./team";

const LETTERS = "abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";

/** 28 letters and digits, about 160 bits. */
export function strongPassword(): string {
  return Array.from({ length: 28 }, () => LETTERS[randomInt(LETTERS.length)]).join("");
}

/**
 * Create a staff account, or promote an existing one. The new password goes only into `out`: a new file that only its owner can read.
 * Without `out` an existing account is promoted and keeps its password.
 */
export async function makeStaff(input: { email: string; role: "staff" | "admin"; out?: string; name?: string }): Promise<{ created: boolean; passwordWritten: boolean }> {
  const problem = emailError(input.email);
  if (problem) throw new Error(problem);
  const email = normalizeEmail(input.email);
  const [existing] = await db().select({ id: users.id, role: users.role }).from(users).where(eq(users.email, email));
  if (!existing && !input.out) throw new Error("A new account needs --out <file> for its password.");

  let passwordHash: string | undefined;
  if (input.out) {
    // "wx" refuses a file that exists, so nothing is overwritten and the mode is ours from the first byte.
    const file = await open(input.out, "wx", 0o600);
    try {
      const password = strongPassword();
      passwordHash = await hashPassword(password);
      await file.chmod(0o600);
      await file.writeFile(`${email}\n${password}\n`);
    } finally {
      await file.close();
    }
  }
  await db().transaction(async (tx) => {
    let id = existing?.id;
    if (id) {
      // A new password signs the old sessions out.
      await tx.update(users).set({ role: input.role, ...(passwordHash ? { passwordHash, sessionVersion: sql`${users.sessionVersion} + 1` } : {}) }).where(eq(users.id, id));
    } else {
      const base = usernameFromEmail(email);
      for (let i = 0; !id && i < 32; i += 1) {
        const [row] = await tx.insert(users).values({ email, username: usernameWithSuffix(base, i), name: input.name?.trim() || null, passwordHash, role: input.role }).onConflictDoNothing().returning({ id: users.id });
        id = row?.id;
      }
      if (!id) throw new Error("No free username for this email address.");
    }
    await audit(tx, { actorId: null, action: "staff.made", entity: "user", entityId: id, data: { role: input.role, was: existing?.role ?? "new", from: "command line" } });
  });
  return { created: !existing, passwordWritten: Boolean(passwordHash) };
}

/** For the last admin with a lost phone. Everybody else is reset on the Staff page. */
export async function resetTwoStepByEmail(input: string): Promise<boolean> {
  const [user] = await db().select({ id: users.id }).from(users).where(eq(users.email, normalizeEmail(input)));
  if (!user) throw new Error("There is no account with this email address.");
  return db().transaction(async (tx) => {
    const reset = await forgetTwoStep(tx, user.id);
    if (reset) await audit(tx, { actorId: null, action: "staff.two_step_reset", entity: "user", entityId: user.id, data: { from: "command line" } });
    return reset;
  });
}
