import { randomBytes } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { planBySlug, type PlanSlug } from "@/lib/plans";
import { emailError, isEmailIdentifier, normalizeEmail, normalizeUsername, passwordError, usernameError } from "./identifiers";
import { hashPassword, verifyPassword } from "./password";

export type MemberRecord = typeof users.$inferSelect;

const DUPLICATE = "An account with that email or username already exists.";

let dummyHash: Promise<string> | null = null;

function dummyPasswordHash(): Promise<string> {
  dummyHash ??= hashPassword("choovie-dummy-password");
  return dummyHash;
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

export async function findUserByIdentifier(identifier: string): Promise<MemberRecord | null> {
  const trimmed = identifier.trim();
  if (!trimmed) return null;
  if (isEmailIdentifier(trimmed)) {
    const [row] = await db().select().from(users).where(eq(users.email, normalizeEmail(trimmed))).limit(1);
    return row ?? null;
  }
  const [row] = await db()
    .select()
    .from(users)
    .where(sql`lower(${users.username}) = ${normalizeUsername(trimmed).toLowerCase()}`)
    .limit(1);
  return row ?? null;
}

/** Check the password. Unknown identifiers and bad passwords both return null. */
export async function authenticate(identifier: string, password: string): Promise<MemberRecord | null> {
  const user = await findUserByIdentifier(identifier);
  const stored = user?.passwordHash;
  const matches = stored ? await verifyPassword(password, stored) : await verifyPassword(password, await dummyPasswordHash());
  if (!user || !stored || !matches) return null;
  return user;
}

export type RegisterInput = {
  email: string;
  /** Omit to generate a unique login name. An empty string stays invalid. */
  username?: string;
  password: string;
  displayName?: string;
  plan?: string | null;
  /** Test seam for a username collision. Production omits this. */
  usernameCandidates?: readonly string[];
};

export type RegisterResult =
  | { ok: true; memberId: string }
  | { ok: false; error: string; status: 400 | 409 };

/** A login name that passes usernameError. Not derived from the display name. */
export function generatedUsername(token?: string): string {
  const source = (token ?? randomBytes(8).toString("hex")).toLowerCase().replace(/[^a-z0-9]/g, "");
  const username = `u${source}`.slice(0, 32);
  if (!usernameError(username)) return username;
  return `u${randomBytes(8).toString("hex")}`;
}

function uniqueConstraint(error: unknown): string {
  const seen = new Set<unknown>();
  let current: unknown = error;
  while (current && typeof current === "object" && !seen.has(current)) {
    seen.add(current);
    const record = current as { constraint?: unknown; constraint_name?: unknown; message?: unknown };
    if (typeof record.constraint === "string" && record.constraint) return record.constraint;
    if (typeof record.constraint_name === "string" && record.constraint_name) return record.constraint_name;
    if (typeof record.message === "string") {
      const match = record.message.match(/unique constraint "([^"]+)"/i);
      if (match?.[1]) return match[1];
    }
    current = "cause" in current ? (current as { cause?: unknown }).cause : undefined;
  }
  return "";
}

async function emailTaken(email: string): Promise<boolean> {
  const [row] = await db().select({ id: users.id }).from(users).where(eq(users.email, normalizeEmail(email))).limit(1);
  return Boolean(row);
}

type InsertOutcome = { ok: true; memberId: string } | { ok: false; kind: "email" | "username" };

async function insertMember(input: {
  email: string;
  username: string;
  password: string;
  displayName: string;
  plan: string | null;
}): Promise<InsertOutcome> {
  const selected = input.plan ? planBySlug(input.plan) : null;
  try {
    const [row] = await db()
      .insert(users)
      .values({
        email: normalizeEmail(input.email),
        username: normalizeUsername(input.username),
        passwordHash: await hashPassword(input.password),
        name: input.displayName || null,
        selectedPlanSlug: (selected?.slug ?? null) as PlanSlug | null,
      })
      .returning({ id: users.id });
    return { ok: true, memberId: row.id };
  } catch (error) {
    if (!isUniqueViolation(error)) throw error;
    const constraint = uniqueConstraint(error);
    if (/email/i.test(constraint)) return { ok: false, kind: "email" };
    if (/username/i.test(constraint)) return { ok: false, kind: "username" };
    if (await emailTaken(input.email)) return { ok: false, kind: "email" };
    return { ok: false, kind: "username" };
  }
}

export async function registerMember(input: RegisterInput): Promise<RegisterResult> {
  const emailProblem = emailError(input.email);
  if (emailProblem) return { ok: false, error: emailProblem, status: 400 };
  const passwordProblem = passwordError(input.password);
  if (passwordProblem) return { ok: false, error: passwordProblem, status: 400 };

  const displayName = input.displayName?.trim() ?? "";
  if (displayName.length > 80) return { ok: false, error: "Use a shorter display name.", status: 400 };
  const explicit = input.username !== undefined;
  if (explicit) {
    const usernameProblem = usernameError(input.username ?? "");
    if (usernameProblem) return { ok: false, error: usernameProblem, status: 400 };
    const inserted = await insertMember({
      email: input.email,
      username: input.username ?? "",
      password: input.password,
      displayName,
      plan: input.plan ?? null,
    });
    if (inserted.ok) return inserted;
    return { ok: false, error: DUPLICATE, status: 409 };
  }

  if (await emailTaken(input.email)) return { ok: false, error: DUPLICATE, status: 409 };
  const supplied = input.usernameCandidates;
  const attempts = supplied && supplied.length > 0 ? supplied.length : 8;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    const username = supplied ? supplied[attempt] : generatedUsername();
    if (!username || usernameError(username)) continue;
    const inserted = await insertMember({
      email: input.email,
      username,
      password: input.password,
      displayName,
      plan: input.plan ?? null,
    });
    if (inserted.ok) return inserted;
    if (inserted.kind === "email") return { ok: false, error: DUPLICATE, status: 409 };
  }
  return { ok: false, error: "The account could not be created. Try again.", status: 409 };
}

export async function saveSelectedPlan(memberId: string, slug: string): Promise<void> {
  const plan = planBySlug(slug);
  if (!plan) return;
  await db().update(users).set({ selectedPlanSlug: plan.slug }).where(eq(users.id, memberId));
}
