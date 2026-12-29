// Two-step login for the staff area: after the password a code from the phone. Each person switches it on for themselves.
// The password alone still opens the shop as a member; src/lib/staff/access.ts asks for the code before every staff page and action.
import { createCipheriv, createDecipheriv, createHmac, randomBytes, randomInt } from "node:crypto";
import { and, eq, isNotNull, isNull, lt, sql } from "drizzle-orm";
import { db } from "@/db";
import { staffSecondSteps, staffTwoStep } from "@/db/schema";
import { audit } from "@/lib/audit";
import { keyFor } from "@/lib/auth/keys";
import { allowSecondStep, forgetSecondStepTries, TOO_MANY } from "@/lib/auth/limits";
import { base32, matchingStep } from "@/lib/auth/totp";
import { now } from "@/lib/clock";
import type { StaffLogin } from "./access";

export type TwoStepResult = { ok: true; spareCodes?: string[] } | { ok: false; message: string };
const no = (message: string): TwoStepResult => ({ ok: false, message });
const WRONG = "That code is not right. Codes change every 30 seconds: type the one you see now.";

function lock(secret: Buffer): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", keyFor("two-step"), iv);
  const sealed = Buffer.concat([cipher.update(secret), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), sealed]).toString("base64");
}

/** Null when AUTH_SECRET is another one now. Then no code fits until an admin resets the two-step login. */
function unlock(stored: string): Buffer | null {
  const bytes = Buffer.from(stored, "base64");
  try {
    const decipher = createDecipheriv("aes-256-gcm", keyFor("two-step"), bytes.subarray(0, 12), { authTagLength: 16 });
    decipher.setAuthTag(bytes.subarray(12, 28));
    return Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]);
  } catch {
    return null;
  }
}

const clean = (code: string) => code.replace(/[\s-]/g, "").toUpperCase();
const SPARE_LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const hashSpare = (code: string) => createHmac("sha256", keyFor("two-step")).update(`spare:${clean(code)}`).digest("base64url");
const newSpareCode = () => Array.from({ length: 12 }, (_, at) => (at === 4 || at === 8 ? "-" : "") + SPARE_LETTERS[randomInt(SPARE_LETTERS.length)]).join("");

export type TwoStepState = { state: "off" } | { state: "setup"; key: string; uri: string } | { state: "on"; since: Date; spareLeft: number };

export async function readTwoStep(member: { id: string; email: string }): Promise<TwoStepState> {
  const [row] = await db().select().from(staffTwoStep).where(eq(staffTwoStep.memberId, member.id));
  if (row?.confirmedAt) return { state: "on", since: row.confirmedAt, spareLeft: row.spareCodes.length };
  const secret = row && unlock(row.secret);
  if (!secret) return { state: "off" };
  const key = base32(secret);
  const issuer = encodeURIComponent("Choovie Rentals");
  return { state: "setup", key, uri: `otpauth://totp/${issuer}:${encodeURIComponent(member.email)}?secret=${key}&issuer=${issuer}` };
}

/** A new key for the phone app. Nothing is asked for until its first code was right. */
export async function startTwoStep(memberId: string): Promise<TwoStepResult> {
  const fresh = { secret: lock(randomBytes(20)), lastStep: 0, spareCodes: [] };
  const rows = await db().insert(staffTwoStep).values({ memberId, ...fresh }).onConflictDoUpdate({ target: staffTwoStep.memberId, set: fresh, setWhere: isNull(staffTwoStep.confirmedAt) }).returning({ id: staffTwoStep.memberId });
  return rows.length ? { ok: true } : no("Two-step login is on already.");
}

/** The first right code switches it on. The answer holds the spare codes, the only time they can be read. */
export async function confirmTwoStep(login: StaffLogin, code: string): Promise<TwoStepResult> {
  if (!(await allowSecondStep(login.id))) return no(TOO_MANY);
  const [row] = await db().select().from(staffTwoStep).where(eq(staffTwoStep.memberId, login.id));
  if (!row) return no("Start again: load this page and scan the new picture.");
  if (row.confirmedAt) return no("Two-step login is on already.");
  const secret = unlock(row.secret);
  const at = now();
  const step = secret && matchingStep(secret, clean(code), at);
  if (!step) return no(WRONG);
  const spareCodes = Array.from({ length: 8 }, newSpareCode);
  const done = await db().transaction(async (tx) => {
    const rows = await tx.update(staffTwoStep).set({ confirmedAt: at, lastStep: step, spareCodes: spareCodes.map(hashSpare) }).where(and(eq(staffTwoStep.memberId, login.id), isNull(staffTwoStep.confirmedAt), eq(staffTwoStep.secret, row.secret))).returning({ id: staffTwoStep.memberId });
    if (!rows.length) return false;
    // The person who sets it up has just shown the code, so this login goes on.
    if (login.loginId) await tx.insert(staffSecondSteps).values({ loginId: login.loginId, memberId: login.id, endsAt: login.ends }).onConflictDoNothing();
    await audit(tx, { actorId: login.id, action: "staff.two_step_on", entity: "user", entityId: login.id, data: {} });
    return true;
  });
  if (!done) return no("Start again: load this page and scan the new picture.");
  await forgetSecondStepTries(login.id);
  return { ok: true, spareCodes };
}

/** Right once: a code of the phone, or a spare code that is then used up. */
async function takeCode(memberId: string, typed: string): Promise<TwoStepResult> {
  if (!(await allowSecondStep(memberId))) return no(TOO_MANY);
  const code = clean(typed);
  const mine = and(eq(staffTwoStep.memberId, memberId), isNotNull(staffTwoStep.confirmedAt));
  const [row] = await db().select().from(staffTwoStep).where(mine);
  if (!row) return no("Two-step login is off.");
  const secret = unlock(row.secret);
  const step = secret && matchingStep(secret, code, now());
  const spare = hashSpare(code);
  const used = step
    ? await db().update(staffTwoStep).set({ lastStep: step }).where(and(mine, lt(staffTwoStep.lastStep, step))).returning({ id: staffTwoStep.memberId })
    : await db().update(staffTwoStep).set({ spareCodes: sql`array_remove(${staffTwoStep.spareCodes}, ${spare})` }).where(and(mine, sql`${spare} = any(${staffTwoStep.spareCodes})`)).returning({ id: staffTwoStep.memberId });
  if (!used.length) return no(step ? "That code was used already. Wait for the next one." : WRONG);
  await forgetSecondStepTries(memberId);
  return { ok: true };
}

/** After the password. From then on this login opens the staff area, until it ends. */
export async function passSecondStep(login: StaffLogin, code: string): Promise<TwoStepResult> {
  if (!login.loginId) return no("Log in again first.");
  const result = await takeCode(login.id, code);
  if (result.ok) await db().insert(staffSecondSteps).values({ loginId: login.loginId, memberId: login.id, endsAt: login.ends }).onConflictDoNothing();
  return result;
}

export async function stopTwoStep(memberId: string, code: string): Promise<TwoStepResult> {
  const result = await takeCode(memberId, code);
  if (!result.ok) return result;
  await db().transaction(async (tx) => {
    await tx.delete(staffTwoStep).where(eq(staffTwoStep.memberId, memberId));
    await audit(tx, { actorId: memberId, action: "staff.two_step_off", entity: "user", entityId: memberId, data: {} });
  });
  return { ok: true };
}
