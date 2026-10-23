import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { emailSender, setEmailSender } from "../../src/lib/email";
import { ResendSender } from "../../src/lib/email/resend";

const keys = ["EMAIL_PROVIDER", "RESEND_API_KEY", "EMAIL_FROM"] as const;
const saved = Object.fromEntries(keys.map((k) => [k, process.env[k]]));

function env(values: Partial<Record<(typeof keys)[number], string>>) {
  setEmailSender(undefined);
  for (const k of keys) delete process.env[k];
  Object.assign(process.env, values);
}

afterEach(() => {
  for (const k of keys) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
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
  assert.match(text, /smtp-unknown/);
  assert.doesNotMatch(text, /re_secret_value/);
});
