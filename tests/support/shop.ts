import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { asc, eq } from "drizzle-orm";
import { db } from "../../src/db";
import { discCopies, discountCodes, discs, emailOutbox, payments, subscriptions, titles, users } from "../../src/db/schema";
import type { DiscFormat } from "../../src/lib/catalog/types";
import { newDiscCode } from "../../src/lib/rentals/codes";
import { emptyAccountTables } from "../auth/db";
import "./search";

/** Members, orders and the whole catalog gone. Only ever on the throwaway test database: emptyAccountTables refuses any other. */
export async function emptyShop() {
  await emptyAccountTables();
  await db().delete(discCopies);
  await db().delete(discs);
  await db().delete(titles);
}

export async function addMember(name = "ada") {
  const [row] = await db().insert(users).values({ email: `${name}@example.com`, username: name, passwordHash: "not-a-login-secret" }).returning({ id: users.id });
  assert.ok(row);
  return row.id;
}

type DiscSetup = { name?: string; format?: DiscFormat; copies?: number } & Partial<typeof titles.$inferInsert>;

/** A title with one disc and this many copies on the shelf. Returns the disc id. */
export async function addDisc({ name = "Made", format = "4K UHD", copies = 1, ...title }: DiscSetup = {}) {
  const [row] = await db().insert(titles).values({ slug: `t-${randomUUID()}`, name, ...title }).returning({ id: titles.id });
  const [disc] = await db().insert(discs).values({ titleId: row!.id, format }).returning({ id: discs.id });
  if (copies > 0) await db().insert(discCopies).values(Array.from({ length: copies }, () => ({ discId: disc!.id, code: newDiscCode() })));
  return disc!.id;
}

export async function addDiscs(count: number, setup: DiscSetup = {}) {
  const ids: string[] = [];
  for (let i = 0; i < count; i += 1) ids.push(await addDisc({ name: `Film ${i + 1}`, ...setup }));
  return ids;
}

/** These discs and as many others as a full order needs. */
export async function fullOrder(ids: string[] = [], size = 6) {
  return [...ids, ...(await addDiscs(size - ids.length, { copies: 3 }))];
}

/** A request as our own page sends it. */
export function fromPage(path: string, method: string, body?: unknown, headers: Record<string, string> = {}) {
  return new Request(`http://localhost:3000${path}`, {
    method,
    headers: { "content-type": "application/json", host: "localhost:3000", origin: "http://localhost:3000", ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

export async function addCode(code = "20OFF", percentOff = 20, more: Partial<typeof discountCodes.$inferInsert> = {}) {
  const [row] = await db().insert(discountCodes).values({ code, percentOff, ...more }).returning({ id: discountCodes.id });
  return row!.id;
}

export async function mailsOf(memberId: string) {
  const rows = await db().select({ kind: emailOutbox.kind }).from(emailOutbox).where(eq(emailOutbox.memberId, memberId)).orderBy(asc(emailOutbox.createdAt));
  return rows.map((row) => row.kind);
}

export async function paymentsOf(memberId: string) {
  return db().select().from(payments).where(eq(payments.memberId, memberId)).orderBy(asc(payments.createdAt));
}

export async function plansOf(memberId: string) {
  return db().select().from(subscriptions).where(eq(subscriptions.userId, memberId)).orderBy(asc(subscriptions.createdAt));
}

export const ADDRESS = { fullName: "Ada Lovelace", line1: "1 Main St", line2: "", city: "Milwaukee", region: "WI", postalCode: "53202", phone: "" };
