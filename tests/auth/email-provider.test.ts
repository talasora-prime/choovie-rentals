import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { emailSender, resetEmailWarnings, setEmailSender } from "../../src/lib/email";
import { ResendSender } from "../../src/lib/email/resend";

const keys = ["EMAIL_PROVIDER", "RESEND_API_KEY", "EMAIL_FROM", "NODE_ENV"] as const;
const saved = Object.fromEntries(keys.map((k) => [k, process.env[k]]));

function env(values: Partial<Record<(typeof keys)[number], string>>) {
  setEmailSender(undefined);
  resetEmailWarnings();
  for (const k of keys) delete process.env[k];
  Object.assign(process.env, values);
}

afterEach(() => {
  for (const k of keys) {
    if (saved[k] === undefined) delete process.env[k];
    else (process.env as Record<string, string | undefined>)[k] = saved[k];
  }
  setEmailSender(undefined);
});

test("unset EMAIL_PROVIDER uses Resend only when key and from are set", () => {
  env({});
  assert.equal(emailSender(), null);
  env({ RESEND_API_KEY: "re_test_dummy", EMAIL_FROM: "a@example.com" });
  assert.ok(emailSender() instanceof ResendSender);
});

test("EMAIL_PROVIDER=resend without a key sends nothing", () => {
  env({ EMAIL_PROVIDER: "resend", EMAIL_FROM: "a@example.com" });
  assert.equal(emailSender(), null);
});

test("none and fake disable sending even with a key", () => {
  for (const p of ["none", "fake", "NONE"]) {
    env({ EMAIL_PROVIDER: p, RESEND_API_KEY: "re_test_dummy", EMAIL_FROM: "a@example.com" });
    assert.equal(emailSender(), null);
  }
});

test("unknown provider sends nothing and warns without secrets", (t) => {
  const warn = t.mock.method(console, "warn", () => {});
  env({ EMAIL_PROVIDER: "smtp-unknown", RESEND_API_KEY: "re_secret_value", EMAIL_FROM: "a@example.com" });
  assert.equal(emailSender(), null);
  assert.equal(warn.mock.callCount(), 1);
  const text = String(warn.mock.calls[0].arguments[0]);
  assert.match(text, /unrecognized/);
  assert.match(text, /resend, none, fake/);
  assert.doesNotMatch(text, /smtp-unknown/);
  assert.doesNotMatch(text, /re_secret_value/);
  assert.doesNotMatch(text, /a@example\.com/);
});

function warnings(t: import("node:test").TestContext) {
  return t.mock.method(console, "warn", () => {});
}

test("incomplete Resend config warns once, names the missing variable, never values", (t) => {
  const warn = warnings(t);
  env({ EMAIL_PROVIDER: "resend", EMAIL_FROM: "from@example.com" });
  assert.equal(emailSender(), null);
  assert.equal(emailSender(), null);
  assert.equal(warn.mock.callCount(), 1);
  const text = String(warn.mock.calls[0].arguments[0]);
  assert.match(text, /RESEND_API_KEY/);
  assert.doesNotMatch(text, /from@example\.com/);
});

test("unset provider with only a key warns about EMAIL_FROM without the key value", (t) => {
  const warn = warnings(t);
  env({ RESEND_API_KEY: "re_secret_value" });
  assert.equal(emailSender(), null);
  assert.equal(warn.mock.callCount(), 1);
  const text = String(warn.mock.calls[0].arguments[0]);
  assert.match(text, /EMAIL_FROM/);
  assert.doesNotMatch(text, /re_secret_value/);
});

test("unset provider with only EMAIL_FROM warns about RESEND_API_KEY", (t) => {
  const warn = warnings(t);
  env({ EMAIL_FROM: "from@example.com" });
  assert.equal(emailSender(), null);
  assert.equal(warn.mock.callCount(), 1);
  const text = String(warn.mock.calls[0].arguments[0]);
  assert.match(text, /RESEND_API_KEY/);
  assert.doesNotMatch(text, /from@example\.com/);
});

test("nothing configured, or provider none, stays quiet", (t) => {
  const warn = warnings(t);
  env({});
  assert.equal(emailSender(), null);
  env({ EMAIL_PROVIDER: "none" });
  assert.equal(emailSender(), null);
  env({ EMAIL_PROVIDER: "fake" });
  assert.equal(emailSender(), null);
  assert.equal(warn.mock.callCount(), 0);
});

test("EMAIL_PROVIDER=fake in production warns", (t) => {
  const warn = warnings(t);
  env({ EMAIL_PROVIDER: "fake", NODE_ENV: "production", RESEND_API_KEY: "re_secret_value" });
  assert.equal(emailSender(), null);
  assert.equal(warn.mock.callCount(), 1);
  const text = String(warn.mock.calls[0].arguments[0]);
  assert.match(text, /fake/);
  assert.match(text, /production/);
  assert.doesNotMatch(text, /re_secret_value/);
});
