import assert from "node:assert/strict";
import { mock, test } from "node:test";
import { emptyAccountTables, migrateLoginDatabase } from "./auth/db";
import {
  deleteDisposableTarget,
  migrateDisposableTarget,
  openFrameworkDisposableTarget,
  requireDisposableTarget,
} from "./disposable-target";

const USER = "user-do-not-leak";
const PASSWORD = "pw-do-not-leak";
const MISSING_DISPOSABLE_URL = "A disposable database URL is required.";
const UNPARSABLE_DISPOSABLE_URL = "The database URL could not be parsed.";
const UNDESIGNATED_DISPOSABLE_TARGET = "The database target is not an explicitly designated disposable database.";
const CI_FRAMEWORK_URL = "postgres://framework_test:framework_test@framework-postgres:55432/choovie_framework_test";
const CI_AUTH_URL = "postgres://auth_test:auth_test@auth-postgres:55431/choovie_auth_test";
const NO_THROW = Symbol("no-throw");

function disposableUrl(host: string, port: string, database: string): string {
  return `postgres://${USER}:${PASSWORD}@${host}:${port}/${database}`;
}

function assertSafeError(error: Error, rawUrl: string): void {
  assert.equal(error.message.includes(USER), false);
  assert.equal(error.message.includes(PASSWORD), false);
  assert.equal(error.message.includes(rawUrl), false);
  assert.equal(error.message.includes("postgres://"), false);
}

function captureError(run: () => unknown): Error {
  let thrown: unknown = NO_THROW;
  try {
    run();
  } catch (error) {
    thrown = error;
  }
  if (thrown === NO_THROW) assert.fail("expected the disposable-target guard to throw");
  assert.ok(thrown instanceof Error);
  return thrown;
}

async function captureAsyncError(run: () => Promise<unknown>): Promise<Error> {
  let thrown: unknown = NO_THROW;
  try {
    await run();
  } catch (error) {
    thrown = error;
  }
  if (thrown === NO_THROW) assert.fail("expected the disposable-target guard to throw");
  assert.ok(thrown instanceof Error);
  return thrown;
}

function expectRejected(url: string, message = UNDESIGNATED_DISPOSABLE_TARGET): void {
  const error = captureError(() => requireDisposableTarget(url));
  assert.equal(error.message, message);
  assertSafeError(error, url);
}

async function withEnv(values: Record<string, string | undefined>, run: () => Promise<void>): Promise<void> {
  const previous = new Map<string, string | undefined>();
  for (const key of Object.keys(values)) {
    previous.set(key, process.env[key]);
    const next = values[key];
    if (next === undefined) delete process.env[key];
    else process.env[key] = next;
  }
  try {
    await run();
  } finally {
    for (const [key, value] of previous) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
}

test("a missing URL is rejected before any connection", () => {
  for (const url of [undefined, null, ""]) {
    const error = captureError(() => requireDisposableTarget(url));
    assert.equal(error.message, MISSING_DISPOSABLE_URL);
    assert.equal(error.message.includes("postgres://"), false);
  }
});

test("an unparsable URL is rejected without echoing secrets", () => {
  const raw = `postgres://${USER}:${PASSWORD}@`;
  const error = captureError(() => requireDisposableTarget(raw));
  assert.equal(error.message, UNPARSABLE_DISPOSABLE_URL);
  assertSafeError(error, raw);
});

test("127.0.0.1:55441/choovie_qa_cart is rejected", () => {
  expectRejected(disposableUrl("127.0.0.1", "55441", "choovie_qa_cart"));
});

test("port 55441 is rejected for choovie_framework_test", () => {
  expectRejected(disposableUrl("127.0.0.1", "55441", "choovie_framework_test"));
});

test("port 5432 and database choovie are rejected", () => {
  expectRejected(disposableUrl("127.0.0.1", "5432", "choovie"));
  expectRejected(disposableUrl("localhost", "5432", "choovie_framework_test"));
});

test("choovie_login on a non-default localhost port is rejected", () => {
  expectRejected(disposableUrl("localhost", "55451", "choovie_login"));
});

test("a staging-shaped database name is rejected", () => {
  expectRejected(disposableUrl("127.0.0.1", "55451", "choovie_staging"));
});

test("a preview-shaped database name is rejected", () => {
  expectRejected(disposableUrl("127.0.0.1", "55451", "pr_1042_preview"));
});

test("CI=true does not accept the qa-cart URL", async () => {
  const url = disposableUrl("127.0.0.1", "55441", "choovie_qa_cart");
  await withEnv({ CI: "true" }, async () => {
    expectRejected(url);
  });
});

test("a generic opt-in variable does not accept the qa-cart URL", async () => {
  const url = disposableUrl("127.0.0.1", "55441", "choovie_qa_cart");
  await withEnv({ ALLOW_DISPOSABLE_DATABASE: "1", CI: undefined }, async () => {
    expectRejected(url);
  });
});

test("shared names are rejected on an allowed port", () => {
  expectRejected(disposableUrl("127.0.0.1", "55451", "choovie"));
  expectRejected(disposableUrl("127.0.0.1", "55451", "choovie_qa_cart"));
  expectRejected(disposableUrl("127.0.0.1", "55433", "choovie_framework_test"));
  expectRejected(disposableUrl("localhost", "55445", "choovie_followup_account"));
  expectRejected("postgres://127.0.0.1/choovie_framework_test");
  expectRejected("postgres://example.com:55451/choovie_framework_test");
  expectRejected("http://127.0.0.1:55451/choovie_framework_test");
});

test("the CI framework service URL is disposable", async () => {
  await withEnv({ CI: undefined }, async () => {
    assert.equal(requireDisposableTarget(CI_FRAMEWORK_URL), CI_FRAMEWORK_URL);
  });
});

test("the CI auth service URL is disposable", async () => {
  await withEnv({ CI: undefined }, async () => {
    assert.equal(requireDisposableTarget(CI_AUTH_URL), CI_AUTH_URL);
  });
});

test("CI service hosts accept only their exact port and database", () => {
  expectRejected("postgres://framework_test:framework_test@framework-postgres:55432/choovie_auth_test");
  expectRejected("postgres://framework_test:framework_test@framework-postgres:5432/choovie_framework_test");
  expectRejected("postgres://auth_test:auth_test@auth-postgres:55431/choovie_framework_test");
  expectRejected("postgres://auth_test:auth_test@auth-postgres:55432/choovie_auth_test");
});

test("designated local disposable databases pass", () => {
  const urls = [
    disposableUrl("127.0.0.1", "55451", "choovie_framework_test"),
    disposableUrl("127.0.0.1", "55451", "choovie_followup_cart"),
    disposableUrl("127.0.0.1", "55452", "choovie_followup_account"),
    disposableUrl("localhost", "55452", "choovie_auth_test"),
  ];
  for (const url of urls) {
    assert.equal(requireDisposableTarget(url), url);
  }
});

test("the validated string keeps the original connection string", () => {
  const url = `${disposableUrl("127.0.0.1", "55451", "choovie_framework_test")}?sslmode=disable`;
  assert.equal(requireDisposableTarget(url), url);
});

test("a missing framework URL throws before connect when DATABASE_URL is the qa-cart URL", async () => {
  const qaCart = disposableUrl("127.0.0.1", "55441", "choovie_qa_cart");
  await withEnv({ FRAMEWORK_TEST_DATABASE_URL: undefined, DATABASE_URL: qaCart, CI: "true" }, async () => {
    const order: string[] = [];
    const connect = mock.fn((connectionString: string) => {
      order.push(`connect:${connectionString}`);
      return { connectionString };
    });
    const migrate = mock.fn(async () => {
      order.push("migrate");
    });
    const deletePlans = mock.fn(async () => {
      order.push("delete");
    });
    const error = await captureAsyncError(() => openFrameworkDisposableTarget({ connect, migrate, deletePlans }));
    assert.equal(error.message, MISSING_DISPOSABLE_URL);
    assertSafeError(error, qaCart);
    assert.equal(connect.mock.callCount(), 0);
    assert.equal(migrate.mock.callCount(), 0);
    assert.equal(deletePlans.mock.callCount(), 0);
    assert.deepEqual(order, []);
  });
});

test("a rejected framework URL does not connect, migrate, or delete", async () => {
  const qaCart = disposableUrl("127.0.0.1", "55441", "choovie_qa_cart");
  await withEnv({ FRAMEWORK_TEST_DATABASE_URL: qaCart, DATABASE_URL: qaCart }, async () => {
    const connect = mock.fn((connectionString: string) => connectionString);
    const migrate = mock.fn(async () => {});
    const deletePlans = mock.fn(async () => {});
    const error = await captureAsyncError(() => openFrameworkDisposableTarget({ connect, migrate, deletePlans }));
    assert.equal(error.message, UNDESIGNATED_DISPOSABLE_TARGET);
    assertSafeError(error, qaCart);
    assert.equal(connect.mock.callCount(), 0);
    assert.equal(migrate.mock.callCount(), 0);
    assert.equal(deletePlans.mock.callCount(), 0);
  });
});

test("a passing guard gives the connect spy the validated string", async () => {
  const framework = disposableUrl("127.0.0.1", "55451", "choovie_framework_test");
  const other = disposableUrl("127.0.0.1", "55452", "choovie_followup_account");
  await withEnv({ FRAMEWORK_TEST_DATABASE_URL: framework, DATABASE_URL: other, ALLOW_DISPOSABLE_DATABASE: "1" }, async () => {
    const order: string[] = [];
    const connect = mock.fn((connectionString: string) => {
      order.push("connect");
      return { connectionString };
    });
    const migrate = mock.fn(async () => {
      order.push("migrate");
    });
    const deletePlans = mock.fn(async () => {
      order.push("delete");
    });
    const client = await openFrameworkDisposableTarget({ connect, migrate, deletePlans });
    assert.equal(connect.mock.callCount(), 1);
    assert.equal(connect.mock.calls[0]?.arguments[0], framework);
    assert.notEqual(connect.mock.calls[0]?.arguments[0], other);
    assert.equal(client.connectionString, framework);
    assert.deepEqual(order, ["connect", "migrate", "delete"]);
  });
});

test("a missing framework URL does not fall back to a disposable DATABASE_URL", async () => {
  const other = disposableUrl("127.0.0.1", "55452", "choovie_followup_account");
  await withEnv({ FRAMEWORK_TEST_DATABASE_URL: undefined, DATABASE_URL: other }, async () => {
    const connect = mock.fn((connectionString: string) => connectionString);
    const error = await captureAsyncError(() => openFrameworkDisposableTarget({ connect }));
    assert.equal(error.message, MISSING_DISPOSABLE_URL);
    assert.equal(connect.mock.callCount(), 0);
  });
});

test("migrateDisposableTarget connects with the validated string before migrate or close", async () => {
  const url = disposableUrl("127.0.0.1", "55452", "choovie_followup_account");
  const other = disposableUrl("127.0.0.1", "55441", "choovie_qa_cart");
  const order: string[] = [];
  const connect = mock.fn((connectionString: string) => {
    order.push("connect");
    return { connectionString };
  });
  const migrate = mock.fn(async () => {
    order.push("migrate");
  });
  const close = mock.fn(async () => {
    order.push("close");
  });
  await migrateDisposableTarget(url, { connect, migrate, close });
  assert.equal(connect.mock.callCount(), 1);
  assert.equal(connect.mock.calls[0]?.arguments[0], url);
  assert.notEqual(connect.mock.calls[0]?.arguments[0], other);
  assert.deepEqual(order, ["connect", "migrate", "close"]);
});

test("migrateDisposableTarget does not connect when validation throws", async () => {
  const url = disposableUrl("127.0.0.1", "55441", "choovie_qa_cart");
  const connect = mock.fn((connectionString: string) => ({ connectionString }));
  const migrate = mock.fn(async () => {});
  const close = mock.fn(async () => {});
  const error = await captureAsyncError(() => migrateDisposableTarget(url, { connect, migrate, close }));
  assert.equal(error.message, UNDESIGNATED_DISPOSABLE_TARGET);
  assertSafeError(error, url);
  assert.equal(connect.mock.callCount(), 0);
  assert.equal(migrate.mock.callCount(), 0);
  assert.equal(close.mock.callCount(), 0);
});

test("migrateLoginDatabase rejects the qa-cart URL before connect", async () => {
  const url = disposableUrl("127.0.0.1", "55441", "choovie_qa_cart");
  await withEnv({ DATABASE_URL: url }, async () => {
    const connect = mock.fn((connectionString: string) => ({ connectionString }));
    const migrate = mock.fn(async () => {});
    const close = mock.fn(async () => {});
    const error = await captureAsyncError(() => migrateLoginDatabase({ connect, migrate, close }));
    assert.equal(error.message, UNDESIGNATED_DISPOSABLE_TARGET);
    assertSafeError(error, url);
    assert.equal(connect.mock.callCount(), 0);
    assert.equal(migrate.mock.callCount(), 0);
    assert.equal(close.mock.callCount(), 0);
  });
});

test("emptyAccountTables rejects the qa-cart URL before delete", async () => {
  const url = disposableUrl("127.0.0.1", "55441", "choovie_qa_cart");
  await withEnv({ DATABASE_URL: url }, async () => {
    const deleteAll = mock.fn(async () => {});
    const error = await captureAsyncError(() => emptyAccountTables(deleteAll));
    assert.equal(error.message, UNDESIGNATED_DISPOSABLE_TARGET);
    assertSafeError(error, url);
    assert.equal(deleteAll.mock.callCount(), 0);
  });
});

test("deleteDisposableTarget deletes only after the guard accepts the URL", async () => {
  const rejected = disposableUrl("127.0.0.1", "55441", "choovie_qa_cart");
  const accepted = disposableUrl("127.0.0.1", "55451", "choovie_followup_cart");
  const deleteAll = mock.fn(async () => {});
  const error = await captureAsyncError(() => deleteDisposableTarget(rejected, deleteAll));
  assert.equal(error.message, UNDESIGNATED_DISPOSABLE_TARGET);
  assertSafeError(error, rejected);
  assert.equal(deleteAll.mock.callCount(), 0);
  await deleteDisposableTarget(accepted, deleteAll);
  assert.equal(deleteAll.mock.callCount(), 1);
});
