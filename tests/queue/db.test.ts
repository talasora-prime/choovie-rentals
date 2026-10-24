import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { db } from "../../src/db";
import * as schema from "../../src/db/schema";
import { discs, queueItems, titles, users } from "../../src/db/schema";
import { QueueError } from "../../src/lib/queue/order";
import { addDisc, listQueue, moveDiscToTop, removeDisc, setQueueOrder } from "../../src/lib/queue/queue";
import { emptyAccountTables, finishDatabase, migrateLoginDatabase } from "../auth/db";
import { requireDisposableTarget } from "../disposable-target";

before(async () => {
  await migrateLoginDatabase();
});

beforeEach(async () => {
  await emptyAccountTables();
  await db().delete(discs);
  await db().delete(titles);
});

after(async () => {
  await finishDatabase();
});

async function member(username: string) {
  const [row] = await db()
    .insert(users)
    .values({ email: `${username}@example.com`, username, passwordHash: "not-a-login-secret" })
    .returning({ id: users.id });
  assert.ok(row);
  return row.id;
}

async function disc(slug: string, format: "4K UHD" | "Blu-Ray" | "DVD") {
  const [title] = await db()
    .insert(titles)
    .values({ slug, name: slug, kind: "movie" })
    .returning({ id: titles.id });
  assert.ok(title);
  const [row] = await db().insert(discs).values({ titleId: title.id, format }).returning({ id: discs.id });
  assert.ok(row);
  return row.id;
}

function otherConnection() {
  const url = requireDisposableTarget(process.env.DATABASE_URL);
  const sql = postgres(url, { max: 1 });
  return { sql, database: drizzle(sql, { schema }) };
}

test("a queue is saved per member and rewritten into positions 1..N", async () => {
  const ada = await member("ada-queue");
  const bey = await member("bey-queue");
  const first = await disc("queue-made", "4K UHD");
  const second = await disc("queue-harbor", "Blu-Ray");
  const third = await disc("queue-paper", "DVD");
  await addDisc(db(), ada, first, { maxTitles: 12 });
  await addDisc(db(), ada, second, { maxTitles: 12 });
  await addDisc(db(), ada, first, { maxTitles: 12 });
  let saved = await listQueue(db(), ada);
  assert.deepEqual(saved.map((item) => item.discId), [first, second]);
  saved = await moveDiscToTop(db(), ada, second);
  assert.deepEqual(saved.map((item) => item.position), [1, 2]);
  assert.equal(saved[0]?.discId, second);
  saved = await setQueueOrder(db(), ada, [first, second]);
  assert.deepEqual(saved.map((item) => item.discId), [first, second]);
  await assert.rejects(() => setQueueOrder(db(), ada, [third, second]), (error: unknown) => error instanceof QueueError && error.code === "mismatch");
  assert.deepEqual((await listQueue(db(), ada)).map((item) => item.discId), [first, second]);
  saved = await removeDisc(db(), ada, first);
  assert.deepEqual(saved.map((item) => ({ discId: item.discId, position: item.position })), [{ discId: second, position: 1 }]);
  assert.deepEqual(await listQueue(db(), bey), []);
  await assert.rejects(() => addDisc(db(), ada, third, { maxTitles: 1 }), (error: unknown) => error instanceof QueueError && error.code === "limit");
  assert.equal((await listQueue(db(), ada)).length, 1);
});

test("concurrent adds on separate connections keep both discs", async () => {
  const ada = await member("ada-race");
  const left = await disc("queue-left", "DVD");
  const right = await disc("queue-right", "Blu-Ray");
  const same = await disc("queue-same", "4K UHD");
  const first = otherConnection();
  const second = otherConnection();
  try {
    await Promise.all([
      addDisc(first.database, ada, left, { maxTitles: 12 }),
      addDisc(second.database, ada, right, { maxTitles: 12 }),
    ]);
    const saved = await listQueue(db(), ada);
    assert.deepEqual(saved.map((item) => item.position), [1, 2]);
    assert.deepEqual(new Set(saved.map((item) => item.discId)), new Set([left, right]));
    await Promise.all([
      addDisc(first.database, ada, same, { maxTitles: 12 }),
      addDisc(second.database, ada, same, { maxTitles: 12 }),
    ]);
    const rows = await db().select({ discId: queueItems.discId }).from(queueItems).where(eq(queueItems.userId, ada));
    assert.equal(rows.filter((row) => row.discId === same).length, 1);
  } finally {
    await first.sql.end({ timeout: 1 });
    await second.sql.end({ timeout: 1 });
  }
});
