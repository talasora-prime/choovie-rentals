import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { emailSender, resetEmailWarnings, setEmailSender } from "../../src/lib/email";
import { ResendSender } from "../../src/lib/email/resend";
import { SmtpSender } from "../../src/lib/email/smtp";

const keys = ["EMAIL_PROVIDER", "RESEND_API_KEY", "EMAIL_FROM", "NODE_ENV", "SMTP_HOST", "SMTP_PORT", "SMTP_USER", "SMTP_PASS"] as const;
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

test("unknown provider sends nothing and logs an error naming the value and allowed values, not secrets", (t) => {
  const error = t.mock.method(console, "error", () => {});
  const warn = t.mock.method(console, "warn", () => {});
  env({ EMAIL_PROVIDER: "smtp-unknown", RESEND_API_KEY: "re_secret_value", EMAIL_FROM: "a@example.com", SMTP_PASS: "pass_secret_value" });
  assert.equal(emailSender(), null);
  assert.equal(emailSender(), null);
  assert.equal(error.mock.callCount(), 1);
  assert.equal(warn.mock.callCount(), 0);
  const text = String(error.mock.calls[0].arguments[0]);
  assert.match(text, /unrecognized/);
  assert.match(text, /"smtp-unknown"/);
  assert.match(text, /resend, smtp, none, fake/);
  assert.doesNotMatch(text, /re_secret_value|pass_secret_value/);
  assert.doesNotMatch(text, /a@example\.com/);
});

test("whitespace-padded or mixed-case known providers are still accepted", () => {
  env({ EMAIL_PROVIDER: "  SMTP ", SMTP_HOST: "h", SMTP_PORT: "465", SMTP_USER: "u", SMTP_PASS: "p", EMAIL_FROM: "f@example.com" });
  assert.ok(emailSender() instanceof SmtpSender);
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

const smtpEnv = {
  EMAIL_PROVIDER: "smtp",
  SMTP_HOST: "smtp.example.test",
  SMTP_PORT: "587",
  SMTP_USER: "user-dummy",
  SMTP_PASS: "pass_secret_value",
  EMAIL_FROM: "from@example.com",
};

test("EMAIL_PROVIDER=smtp with full config selects SmtpSender, not Resend", () => {
  env({ ...smtpEnv, RESEND_API_KEY: "re_test_dummy" });
  const sender = emailSender();
  assert.ok(sender instanceof SmtpSender);
  assert.ok(!(sender instanceof ResendSender));
});

test("EMAIL_PROVIDER=resend still selects Resend even when SMTP vars are set", () => {
  env({ ...smtpEnv, EMAIL_PROVIDER: "resend", RESEND_API_KEY: "re_test_dummy" });
  assert.ok(emailSender() instanceof ResendSender);
});

test("incomplete SMTP config sends nothing, names missing vars, never values", (t) => {
  const warn = warnings(t);
  env({ ...smtpEnv, SMTP_PASS: "", SMTP_HOST: "" });
  assert.equal(emailSender(), null);
  assert.equal(emailSender(), null);
  assert.equal(warn.mock.callCount(), 1);
  const text = String(warn.mock.calls[0].arguments[0]);
  assert.match(text, /SMTP_HOST/);
  assert.match(text, /SMTP_PASS/);
  assert.doesNotMatch(text, /user-dummy|from@example\.com|587/);
});

test("SMTP config is read at runtime, not cached", () => {
  env({ ...smtpEnv, SMTP_USER: "" });
  assert.equal(emailSender(), null);
  process.env.SMTP_USER = "user-dummy";
  assert.ok(emailSender() instanceof SmtpSender);
});
