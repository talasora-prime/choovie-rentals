import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import { FrameworkSampleView } from "../src/components/FrameworkSample";
import { readFrameworkSample } from "../src/lib/framework-sample";
import * as schema from "../src/db/schema";
import { plans } from "../src/db/schema";
import { openFrameworkDisposableTarget, requireDisposableTarget } from "./disposable-target";

test("framework view renders ready, empty, and unavailable states", () => {
  const ready = renderToStaticMarkup(
    createElement(FrameworkSampleView, {
      sample: {
        status: "ready",
        database: "choovie_framework_test",
        plans: [{ slug: "framework-local-fixture", name: "Framework local fixture" }],
      },
    }),
  );
  assert.match(ready, /Connected to choovie_framework_test/);
  assert.match(ready, /Framework local fixture/);
  assert.match(ready, /framework-local-fixture/);
  assert.doesNotMatch(ready, /Cinematic Gold/);
  assert.match(ready, /href="\/"/);
  assert.match(ready, /class="btn"/);

  const empty = renderToStaticMarkup(
    createElement(FrameworkSampleView, { sample: { status: "empty", database: "choovie_framework_test" } }),
  );
  assert.match(empty, /The plans table has no rows/);
  assert.doesNotMatch(empty, /Framework local fixture/);
  assert.doesNotMatch(empty, /Cinematic Gold/);

  const unavailable = renderToStaticMarkup(
    createElement(FrameworkSampleView, { sample: { status: "unavailable", reason: "The database could not be read." } }),
  );
  assert.match(unavailable, /Database unavailable/);
  assert.match(unavailable, /The database could not be read/);
  assert.doesNotMatch(unavailable, /Connected to/);
  assert.doesNotMatch(unavailable, /Cinematic Gold/);
});

test("a missing DATABASE_URL is reported without throwing", async () => {
  const previous = process.env.DATABASE_URL;
  delete process.env.DATABASE_URL;
  try {
    const sample = await readFrameworkSample();
    assert.equal(sample.status, "unavailable");
    if (sample.status !== "unavailable") return;
    assert.equal(sample.reason, "DATABASE_URL is not set.");
    assert.equal(sample.reason.includes("postgres://"), false);
  } finally {
    if (previous === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = previous;
  }
});

test("a closed database port is reported without the connection string", async () => {
  const url = "postgres://choovie:super-secret-test@127.0.0.1:1/choovie_framework_test";
  const validated = requireDisposableTarget(url);
  const sql = postgres(validated, { max: 1, connect_timeout: 2 });
  try {
    const sample = await readFrameworkSample(drizzle(sql, { schema }));
    assert.equal(sample.status, "unavailable");
    if (sample.status !== "unavailable") return;
    assert.equal(sample.reason, "The database could not be read.");
    assert.equal(sample.reason.includes("super-secret-test"), false);
    assert.equal(sample.reason.includes("postgres://"), false);
  } finally {
    await sql.end({ timeout: 1 });
  }
});

test("postgres read returns an inserted fixture and an empty table", async () => {
  let sql: postgres.Sql | undefined;
  try {
    sql = await openFrameworkDisposableTarget({
      connect: (connectionString) => {
        const client = postgres(connectionString, { max: 1, connect_timeout: 5 });
        sql = client;
        return client;
      },
      migrate: async (client) => {
        await migrate(drizzle(client, { schema }), { migrationsFolder: "drizzle" });
      },
      deletePlans: async (client) => {
        await drizzle(client, { schema }).delete(plans);
      },
    });
    const database = drizzle(sql, { schema });
    const empty = await readFrameworkSample(database);
    assert.equal(empty.status, "empty");
    if (empty.status !== "empty") return;
    assert.equal(empty.database, "choovie_framework_test");

    await database.insert(plans).values({
      slug: "framework-local-fixture",
      name: "Framework local fixture",
      priceCents: 100,
      discsPerMonth: 1,
      atATime: 1,
      ordersPerMonth: 1,
    });

    const ready = await readFrameworkSample(database);
    assert.equal(ready.status, "ready");
    if (ready.status !== "ready") return;
    assert.equal(ready.database, "choovie_framework_test");
    assert.deepEqual(ready.plans, [{ slug: "framework-local-fixture", name: "Framework local fixture" }]);
  } finally {
    if (sql) await sql.end({ timeout: 1 });
  }
});
