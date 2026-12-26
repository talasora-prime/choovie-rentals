// A failed query must not put its values in the log: names, addresses, tokens. Next.js prints every error it catches.
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { inspect } from "node:util";
import { sql } from "drizzle-orm";
import { closeDb, db } from "../../src/db";
import { DatabaseError } from "../../src/db/errors";
import { users } from "../../src/db/schema";
import { brokenUniqueRule } from "../../src/lib/auth/unique";
import { emptyAccountTables, finishDatabase, migrateLoginDatabase } from "../auth/db";

const SECRET = "ada-private@example.com";

before(() => migrateLoginDatabase());
beforeEach(() => emptyAccountTables());
after(finishDatabase);

async function errorOf(work: () => Promise<unknown>): Promise<DatabaseError> {
  try {
    await work();
  } catch (error) {
    assert.ok(error instanceof DatabaseError, inspect(error));
    // What console.error prints, and everything the error carries.
    const all = `${inspect(error, { depth: 10, showHidden: true })} ${error.stack} ${JSON.stringify(error)}`;
    assert.equal(all.includes(SECRET), false, all);
    assert.doesNotMatch(all, /params|insert into|select "|Key \(/);
    return error;
  }
  throw new Error("The query did not fail.");
}

test("the error has the kind of statement and the code, nothing else", async () => {
  const add = (database: Pick<ReturnType<typeof db>, "insert">) => database.insert(users).values({ email: SECRET, username: SECRET });
  await add(db());
  const twice = await errorOf(() => add(db()));
  assert.equal(twice.message, "Database insert failed (23505)");
  assert.equal(brokenUniqueRule(twice), "users_email_unique", "the site still knows which rule was broken");
  assert.equal((await errorOf(() => db().transaction((tx) => add(tx)))).message, "Database insert failed (23505)");
  assert.equal((await errorOf(() => db().transaction((tx) => tx.transaction((inner) => add(inner))))).message, "Database insert failed (23505)");
  assert.equal((await errorOf(() => db().update(users).set({ role: SECRET as "member" }))).message, "Database update failed (23514)");
});

test("also when Postgres repeats the value in its own message, and for hand-written and relational queries", async () => {
  assert.equal((await errorOf(() => db().select().from(users).where(sql`${users.id} = ${SECRET}`))).message, "Database select failed (22P02)");
  assert.equal((await errorOf(() => db().execute(sql`select ${SECRET}::int`))).message, "Database select failed (22P02)");
  assert.equal((await errorOf(() => db().query.users.findFirst({ where: sql`${users.id} = ${SECRET}` }))).message, "Database select failed (22P02)");
  assert.equal((await errorOf(() => db().execute(sql`-- ${sql.raw(SECRET)}\nnonsense`))).message, "Database query failed (42601)");
});

test("also when the database is away", async () => {
  const right = process.env.DATABASE_URL;
  await closeDb();
  process.env.DATABASE_URL = "postgres://nobody:nothing@127.0.0.1:1/choovie_test_down";
  try {
    assert.equal((await errorOf(() => db().select().from(users).where(sql`${users.email} = ${SECRET}`))).message, "Database select failed (ECONNREFUSED)");
  } finally {
    await closeDb();
    process.env.DATABASE_URL = right;
  }
});
