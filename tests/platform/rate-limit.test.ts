import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { db } from "../../src/db";
import { rateLimits } from "../../src/db/schema";
import { setClockForTests } from "../../src/lib/clock";
import { clearRateLimit, rateLimit } from "../../src/lib/rate-limit";
import { finishDatabase, migrateLoginDatabase } from "../auth/db";
import { deleteDisposableTarget } from "../disposable-target";

const START = "2027-01-05T18:00:00Z";
const later = (seconds: number) => setClockForTests(new Date(Date.parse(START) + seconds * 1000));
const login = { key: "login:198.51.100.5", limit: 3, windowSeconds: 60 };

before(() => migrateLoginDatabase());
beforeEach(async () => {
  await deleteDisposableTarget(process.env.DATABASE_URL, async () => { await db().delete(rateLimits); });
  later(0);
});
after(async () => { setClockForTests(null); await finishDatabase(); });

test("allows the limit, then refuses until the window ends", async () => {
  assert.deepEqual(await rateLimit(login), { allowed: true, remaining: 2, retryAfterSeconds: 0 });
  await rateLimit(login);
  assert.equal((await rateLimit(login)).allowed, true);
  later(20);
  assert.deepEqual(await rateLimit(login), { allowed: false, remaining: 0, retryAfterSeconds: 40 });
  assert.equal((await rateLimit({ ...login, key: "login:other" })).allowed, true);
  later(60);
  assert.deepEqual(await rateLimit(login), { allowed: true, remaining: 2, retryAfterSeconds: 0 });
});

test("tries at the same moment never get past the limit", async () => {
  const results = await Promise.all(Array.from({ length: 25 }, () => rateLimit(login)));
  assert.equal(results.filter((result) => result.allowed).length, 3);
});

test("clearing forgets the tries, old rows are removed, very long keys work", async () => {
  for (let i = 0; i < 4; i += 1) await rateLimit(login);
  await clearRateLimit(login.key);
  assert.equal((await rateLimit(login)).allowed, true);
  later(3600);
  const long = { key: `login:${"x".repeat(100_000)}`, limit: 1, windowSeconds: 60 };
  assert.equal((await rateLimit(long)).allowed, true);
  assert.equal((await rateLimit(long)).allowed, false);
  assert.equal((await db().select().from(rateLimits)).length, 1);
});
