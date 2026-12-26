import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { db } from "../../src/db";
import { discCopies, discs, titles, users } from "../../src/db/schema";
import type { DiscFormat } from "../../src/lib/catalog/types";
import { newDiscCode } from "../../src/lib/rentals/codes";
import { emptyAccountTables } from "../auth/db";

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

/** A request as our own page sends it. */
export function fromPage(path: string, method: string, body?: unknown, headers: Record<string, string> = {}) {
  return new Request(`http://localhost:3000${path}`, {
    method,
    headers: { "content-type": "application/json", host: "localhost:3000", origin: "http://localhost:3000", ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}
