// "Is this address yours?" The link carries its own proof, signed with a key made from AUTH_SECRET, so no table holds it. It belongs to
// one member and one address: after a change of the address it is dead. Nothing is blocked without it; staff and the member see it.
import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { now } from "@/lib/clock";
import { queueEmail } from "@/lib/outbox";
import { keyFor } from "./keys";
import { allowConfirmLink } from "./limits";

const LIFE_MS = 7 * 24 * 60 * 60 * 1000;
export const CONFIRM_LINK_DEAD = "This link has expired, or your email address has changed since. Ask for a new link under Account details.";

const sign = (memberId: string, email: string, ends: string) => createHmac("sha256", keyFor("confirm-email")).update(`${memberId}\n${email}\n${ends}`).digest();

export function confirmPath(memberId: string, email: string, at: Date = now()): string {
  const ends = String(Math.floor((at.getTime() + LIFE_MS) / 1000));
  return `/my-account/confirm-email?token=${memberId}.${ends}.${sign(memberId, email, ends).toString("base64url")}`;
}

/** The member and the address this link is for, or null when it is made up, too old or about an older address. */
export async function readConfirmLink(token: string): Promise<{ id: string; email: string } | null> {
  const [, id, ends, proof] = /^([0-9a-f-]{36})\.(\d{10})\.([\w-]{43})$/.exec(token) ?? [];
  if (!id || !ends || !proof || Number(ends) * 1000 < now().getTime()) return null;
  const [member] = await db().select({ id: users.id, email: users.email }).from(users).where(eq(users.id, id)).catch(() => []);
  return member && timingSafeEqual(Buffer.from(proof, "base64url"), sign(id, member.email, ends)) ? member : null;
}

export async function confirmEmail(token: string): Promise<boolean> {
  const member = await readConfirmLink(token);
  if (!member) return false;
  await db().update(users).set({ emailConfirmedAt: now() }).where(and(eq(users.id, member.id), eq(users.email, member.email), isNull(users.emailConfirmedAt)));
  return true;
}

/** The same email once more. False when one went out just now. */
export async function sendConfirmLink(memberId: string): Promise<boolean> {
  const [member] = await db().select({ email: users.email, confirmed: users.emailConfirmedAt }).from(users).where(eq(users.id, memberId));
  if (!member || member.confirmed) return Boolean(member);
  if (!(await allowConfirmLink(memberId))) return false;
  return queueConfirmLink(db(), memberId, member.email);
}

export const queueConfirmLink = (tx: Parameters<typeof queueEmail>[0], memberId: string, email: string): Promise<boolean> =>
  queueEmail(tx, { kind: "confirm_email", to: email, memberId, dedupeKey: `confirm_email:${randomUUID()}`, at: now() });
