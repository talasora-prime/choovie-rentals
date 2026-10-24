import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { NextRequest } from "next/server";
import { eq, sql } from "drizzle-orm";
import { db } from "../../src/db";
import { passwordResetOutbox, passwordResetTokens, users } from "../../src/db/schema";
import { POST as registerPost } from "../../src/app/api/auth/register/route";
import { POST as resetCompletePost } from "../../src/app/api/auth/reset/complete/route";
import { POST as resetRequestPost } from "../../src/app/api/auth/reset/request/route";
import { GET as authGet, POST as authPost } from "../../src/app/api/auth/[...nextauth]/route";
import { usernameError } from "../../src/lib/auth/identifiers";
import { updateAccountDetails } from "../../src/lib/account/details";
import { authenticate, registerMember } from "../../src/lib/auth/users";
import { completePasswordReset, hashResetToken, requestPasswordReset, waitForResetDeliveries, RESET_REQUEST_MESSAGE, storeResetToken } from "../../src/lib/auth/reset";
import { clearResetRateLimits, clientIp, trustedProxies, UNKNOWN_CLIENT } from "../../src/lib/auth/rate-limit";
import { setEmailSender } from "../../src/lib/email";
import { FakeEmailSender } from "../support/fake-email";
import { readLatestResetDelivery, readLatestResetPath } from "../support/reset";
import { BROWSER_SESSION_MAX_AGE_SECONDS, jwtMaxAgeSeconds, REMEMBER_MAX_AGE_SECONDS, rewriteSetCookie } from "../../src/lib/auth/session-duration";
import { emptyAccountTables, finishDatabase, migrateLoginDatabase } from "./db";

const origin = "http://127.0.0.1:3001";
const TEST_PROXY = "10.0.0.1";

before(async () => {
  await migrateLoginDatabase();
});

beforeEach(async () => {
  await emptyAccountTables();
  clearResetRateLimits();
  // Never reach Resend from tests, even if a developer .env has a key.
  setEmailSender(null);
  // Tests act as if a reverse proxy at TEST_PROXY appends the client address.
  process.env.TRUSTED_PROXY = TEST_PROXY;
});

after(async () => {
  await finishDatabase();
});

function cookieHeader(response: Response, previous = ""): string {
  const next = response.headers
    .getSetCookie()
    .map((header) => header.split(";")[0])
    .filter(Boolean);
  return [previous, ...next].filter(Boolean).join("; ");
}

function sessionCookie(response: Response): string | undefined {
  return response.headers.getSetCookie().find((header) => header.startsWith("authjs.session-token="));
}

async function csrf(jar = ""): Promise<{ token: string; jar: string }> {
  const response = await authGet(new NextRequest(`${origin}/api/auth/csrf`, { headers: jar ? { cookie: jar } : {} }));
  const body = (await response.json()) as { csrfToken?: string };
  assert.equal(typeof body.csrfToken, "string");
  return { token: body.csrfToken ?? "", jar: cookieHeader(response, jar) };
}

async function signIn(identifier: string, password: string, remember: boolean) {
  const { token, jar } = await csrf();
  const response = await authPost(
    new NextRequest(`${origin}/api/auth/callback/credentials`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded", cookie: jar },
      body: new URLSearchParams({
        csrfToken: token,
        identifier,
        password,
        remember: remember ? "1" : "0",
        callbackUrl: `${origin}/my-account`,
      }),
    }),
  );
  return { response, jar: cookieHeader(response, jar) };
}

test("remember durations are 30 days or a browser session with a 12-hour JWT", async () => {
  assert.equal(jwtMaxAgeSeconds(true), REMEMBER_MAX_AGE_SECONDS);
  assert.equal(REMEMBER_MAX_AGE_SECONDS, 30 * 24 * 60 * 60);
  assert.equal(jwtMaxAgeSeconds(false), BROWSER_SESSION_MAX_AGE_SECONDS);
  assert.equal(BROWSER_SESSION_MAX_AGE_SECONDS, 12 * 60 * 60);
  const persistent = "authjs.session-token=abc; Path=/; Expires=Wed, 01 Jan 2030 00:00:00 GMT; HttpOnly";
  const remembered = await rewriteSetCookie(persistent, true);
  assert.match(remembered, /Max-Age=2592000/);
  const session = await rewriteSetCookie(persistent, false);
  assert.equal(/expires=/i.test(session), false);
  assert.equal(/max-age=/i.test(session), false);
  const cleared = "authjs.session-token=; Path=/; Max-Age=0";
  assert.equal(await rewriteSetCookie(cleared, false), cleared);
});

test("registration rejects a short password and a duplicate email or username", async () => {
  const short = await registerPost(
    new Request(`${origin}/api/auth/register`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: "ada@example.com", username: "ada", password: "short" }),
    }),
  );
  assert.equal(short.status, 400);
  assert.match(await short.text(), /at least 8 characters/);

  const created = await registerMember({ email: "Ada@Example.com", username: "Ada", password: "password-1" });
  assert.equal(created.ok, true);
  const duplicateEmail = await registerMember({ email: "ada@example.com", username: "ada-other", password: "password-1" });
  const duplicateUsername = await registerMember({ email: "other@example.com", username: "ADA", password: "password-1" });
  assert.equal(duplicateEmail.ok, false);
  assert.equal(duplicateUsername.ok, false);
  if (!duplicateEmail.ok && !duplicateUsername.ok) {
    assert.equal(duplicateEmail.error, duplicateUsername.error);
    assert.equal(duplicateEmail.error.includes("email or username"), true);
  }
  const [row] = await db().select().from(users);
  assert.equal(row.email, "ada@example.com");
  assert.equal(row.passwordHash?.includes("password-1"), false);
});

test("email-only registration generates a username and still signs in by email", async () => {
  const missingUsername = await registerPost(
    new Request(`${origin}/api/auth/register`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: "api@example.com", password: "password-1" }),
    }),
  );
  assert.equal(missingUsername.status, 200);

  const short = await registerMember({ email: "short@example.com", password: "short" });
  assert.equal(short.ok, false);

  const blank = await registerMember({ email: "blank@example.com", username: "", password: "password-1" });
  assert.equal(blank.ok, false);

  await registerMember({ email: "taken-name@example.com", username: "u1111111111111111", password: "password-1" });
  const created = await registerMember({
    email: "Second@Example.com",
    password: "password-1",
    displayName: "Named Person",
    usernameCandidates: ["u1111111111111111", "not valid", "u2222222222222222"],
  });
  assert.equal(created.ok, true);
  const [row] = await db().select().from(users).where(eq(users.email, "second@example.com"));
  assert.equal(row.username, "u2222222222222222");
  assert.equal(usernameError(row.username), null);
  assert.equal(row.name, "Named Person");
  assert.equal(await authenticate("Named Person", "password-1"), null);
  assert.equal(await authenticate("second@example.com", "password-1") !== null, true);
  assert.equal(await authenticate("u2222222222222222", "password-1") !== null, true);

  const duplicate = await registerMember({ email: "second@example.com", password: "password-1" });
  assert.equal(duplicate.ok, false);
  if (!duplicate.ok) assert.equal(duplicate.error.includes("email or username"), true);

  const another = await registerMember({ email: "generated@example.com", password: "password-1" });
  assert.equal(another.ok, true);
  const [generated] = await db().select().from(users).where(eq(users.email, "generated@example.com"));
  assert.equal(usernameError(generated.username), null);
  assert.equal(generated.name, null);
  assert.equal(generated.username, "generated");
  assert.equal(await authenticate("generated", "password-1") !== null, true);

  const prefixed = await registerMember({ email: "dhan@example.com", password: "password-1" });
  assert.equal(prefixed.ok, true);
  const collided = await registerMember({ email: "Dhan@other.example", password: "password-1", displayName: "Not Dhan" });
  assert.equal(collided.ok, true);
  const names = await db().select({ email: users.email, username: users.username }).from(users);
  const byEmail = new Map(names.map((row) => [row.email, row.username]));
  assert.equal(byEmail.get("dhan@example.com"), "dhan");
  assert.equal(byEmail.get("dhan@other.example"), "dhan2");
  assert.equal(await authenticate("dhan2", "password-1") !== null, true);
  assert.equal(await authenticate("Not Dhan", "password-1"), null);

  const [firstRace, secondRace] = await Promise.all([
    registerMember({ email: "pat@one.example", password: "password-1" }),
    registerMember({ email: "pat@two.example", password: "password-1" }),
  ]);
  assert.equal(firstRace.ok && secondRace.ok, true);
  const raced = await db().select({ username: users.username }).from(users).where(sql`lower(${users.email}) in ('pat@one.example', 'pat@two.example')`);
  assert.deepEqual(raced.map((row) => row.username).sort(), ["pat", "pat2"]);

  const explicit = await registerMember({ email: "kept@example.com", username: "kept-name", password: "password-1" });
  assert.equal(explicit.ok, true);
  if (!explicit.ok) return;
  const renamed = await updateAccountDetails(explicit.memberId, {
    email: "changed@example.com",
    username: "kept-name",
    displayName: "",
    currentPassword: "password-1",
    newPassword: "",
  });
  assert.equal(renamed.ok, true);
  const [kept] = await db().select().from(users).where(eq(users.email, "changed@example.com"));
  assert.equal(kept.username, "kept-name");
  assert.equal(await authenticate("kept-name", "password-1") !== null, true);
  assert.equal(await authenticate("changed@example.com", "password-1") !== null, true);
});

test("bad credentials do not reveal which field matched", async () => {
  await registerMember({ email: "ada@example.com", username: "ada", password: "password-1" });
  assert.equal(await authenticate("ada", "nope"), null);
  assert.equal(await authenticate("missing-person", "password-1"), null);
  const wrongPassword = await signIn("ada", "wrong-password", false);
  const unknownUser = await signIn("nobody", "password-1", false);
  const wrongText = await wrongPassword.response.text();
  const unknownText = await unknownUser.response.text();
  assert.equal(wrongText.includes("wrong-password"), false);
  assert.equal(unknownText.includes("password-1"), false);
  assert.equal(/unknown user|no account|wrong password|email does not/i.test(wrongText + unknownText), false);
  assert.equal(sessionCookie(wrongPassword.response), undefined);
  assert.equal(await authenticate("ada@example.com", "password-1") !== null, true);
  assert.equal(await authenticate("Ada", "password-1") !== null, true);
});

test("remember me sets a 30-day cookie and logout clears it", async () => {
  await registerMember({ email: "ada@example.com", username: "ada", password: "password-1" });
  const remembered = await signIn("ada", "password-1", true);
  const rememberedCookie = sessionCookie(remembered.response);
  assert.ok(rememberedCookie);
  assert.match(rememberedCookie, /Max-Age=2592000/);

  const browser = await signIn("ada", "password-1", false);
  const browserCookie = sessionCookie(browser.response);
  assert.ok(browserCookie);
  assert.equal(/expires=/i.test(browserCookie), false);
  assert.equal(/max-age=/i.test(browserCookie), false);

  const { token, jar } = await csrf(browser.jar);
  const logout = await authPost(
    new NextRequest(`${origin}/api/auth/signout`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded", cookie: jar },
      body: new URLSearchParams({ csrfToken: token, callbackUrl: `${origin}/my-account` }),
    }),
  );
  const cleared = sessionCookie(logout);
  assert.ok(cleared);
  assert.match(cleared, /Max-Age=0|authjs\.session-token=;/);
  const session = await authGet(new NextRequest(`${origin}/api/auth/session`, { headers: { cookie: cookieHeader(logout) } }));
  const body = (await session.json()) as { user?: unknown } | null;
  assert.equal(body?.user ?? null, null);
});

test("reset tokens expire, work once, and stay out of the response body", async () => {
  const created = await registerMember({ email: "ada@example.com", username: "ada", password: "password-1" });
  assert.equal(created.ok, true);
  if (!created.ok) return;

  const expiredToken = "local-reset-token-expired";
  await storeResetToken(created.memberId, expiredToken, { expiresAt: new Date(Date.now() - 1000) });
  const expired = await completePasswordReset(expiredToken, "password-9");
  assert.equal(expired.ok, false);
  if (!expired.ok) assert.equal(expired.reason, "expired");
  assert.equal(await authenticate("ada", "password-1") !== null, true);

  const request = await resetRequestPost(
    new Request(`${origin}/api/auth/reset/request`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ identifier: "ada@example.com" }),
    }),
  );
  const requestText = await request.text();
  assert.equal(request.status, 200);
  assert.equal(requestText.includes(RESET_REQUEST_MESSAGE), true);
  assert.equal(/email was sent|we sent|check your inbox/i.test(requestText), false);
  const hashes = await db().select({ tokenHash: passwordResetTokens.tokenHash }).from(passwordResetTokens);
  assert.equal(hashes.length > 0, true);
  for (const row of hashes) assert.equal(requestText.includes(row.tokenHash), false);
  const resetPath = await readLatestResetPath(created.memberId);
  assert.equal(typeof resetPath, "string");
  assert.equal(requestText.includes(resetPath ?? "missing-reset-path"), false);
  const raw = new URL(resetPath ?? "", origin).searchParams.get("token") ?? "";
  assert.equal(raw.length > 20, true);
  assert.equal(requestText.includes(raw), false);

  const [stored] = await db().select().from(passwordResetTokens).where(eq(passwordResetTokens.tokenHash, hashResetToken(raw)));
  assert.equal(stored.tokenHash === raw, false);
  const completed = await resetCompletePost(
    new Request(`${origin}/api/auth/reset/complete`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ token: raw, password: "password-2" }),
    }),
  );
  const completedText = await completed.text();
  assert.equal(completed.status, 200);
  assert.equal(completedText.includes(raw), false);
  const reused = await completePasswordReset(raw, "password-3");
  assert.equal(reused.ok, false);
  if (!reused.ok) assert.equal(reused.reason, "used");
  assert.equal(await authenticate("ada", "password-2") !== null, true);
  assert.equal(await authenticate("ada", "password-3"), null);
  assert.equal(await authenticate("ada", "password-1"), null);
});

async function resetRequest(identifier: string, ip = "203.0.113.7", forwarded = `${ip}, ${TEST_PROXY}`) {
  const response = await resetRequestPost(
    new Request(`${origin}/api/auth/reset/request`, {
      method: "POST",
      headers: { "content-type": "application/json", host: "evil.example", "x-forwarded-for": forwarded },
      body: JSON.stringify({ identifier }),
    }),
  );
  // Email delivery runs after the response; wait for it so assertions are deterministic.
  await waitForResetDeliveries();
  return response;
}

test("reset email goes through the sender with an APP_URL link and marks the outbox row sent", async () => {
  const previousAppUrl = process.env.APP_URL;
  process.env.APP_URL = "https://choovie.test";
  const fake = new FakeEmailSender();
  setEmailSender(fake);
  try {
    const created = await registerMember({ email: "grace@example.com", username: "grace", password: "password-1" });
    assert.equal(created.ok, true);
    if (!created.ok) return;

    const response = await resetRequest("grace");
    const body = await response.text();
    assert.equal(response.status, 200);
    assert.equal(body.includes(RESET_REQUEST_MESSAGE), true);

    assert.equal(fake.sent.length, 1);
    const [mail] = fake.sent;
    assert.equal(mail.to, "grace@example.com");
    assert.match(mail.idempotencyKey ?? "", /^password-reset\/[0-9a-f-]{36}$/);
    const resetPath = await readLatestResetPath(created.memberId);
    const link = new URL(resetPath ?? "", "https://choovie.test").toString();
    assert.equal(link.startsWith("https://choovie.test/my-account/reset?token="), true);
    assert.equal(mail.text.includes(link), true);
    assert.equal(mail.html.includes(link), true);
    assert.equal(mail.text.includes("evil.example") || mail.html.includes("evil.example"), false);
    assert.equal(body.includes(new URL(link).searchParams.get("token") ?? "missing"), false);

    const delivery = await readLatestResetDelivery(created.memberId);
    assert.equal(delivery?.sentAt instanceof Date, true);
    assert.equal(delivery?.attempts, 1);
    assert.equal(delivery?.lastError, null);

    // Unknown accounts get the same response and no email.
    const unknown = await resetRequest("nobody@example.com", "203.0.113.8");
    assert.equal(unknown.status, 200);
    assert.equal((await unknown.text()) === body, true);
    assert.equal(fake.sent.length, 1);
  } finally {
    if (previousAppUrl === undefined) delete process.env.APP_URL;
    else process.env.APP_URL = previousAppUrl;
  }
});

test("a failed reset email keeps the generic response and records the error without the token", async () => {
  const previousAppUrl = process.env.APP_URL;
  process.env.APP_URL = "https://choovie.test";
  const fake = new FakeEmailSender();
  fake.failWith = "validation_error: domain is not verified";
  setEmailSender(fake);
  try {
    const created = await registerMember({ email: "linus@example.com", username: "linus", password: "password-1" });
    assert.equal(created.ok, true);
    if (!created.ok) return;
    const response = await resetRequest("linus@example.com");
    assert.equal(response.status, 200);
    assert.equal((await response.text()).includes(RESET_REQUEST_MESSAGE), true);
    const delivery = await readLatestResetDelivery(created.memberId);
    assert.equal(delivery?.sentAt, null);
    assert.equal(delivery?.attempts, 1);
    assert.equal(delivery?.lastError?.includes("domain is not verified"), true);
    const token = new URL((await readLatestResetPath(created.memberId)) ?? "", origin).searchParams.get("token") ?? "missing";
    assert.equal(delivery?.lastError?.includes(token), false);
  } finally {
    if (previousAppUrl === undefined) delete process.env.APP_URL;
    else process.env.APP_URL = previousAppUrl;
  }
});

test("without a sender the reset stays in the outbox unsent", async () => {
  const created = await registerMember({ email: "hopper@example.com", username: "hopper", password: "password-1" });
  assert.equal(created.ok, true);
  if (!created.ok) return;
  const response = await resetRequest("hopper");
  assert.equal(response.status, 200);
  assert.equal(typeof (await readLatestResetPath(created.memberId)), "string");
  const delivery = await readLatestResetDelivery(created.memberId);
  assert.equal(delivery?.sentAt, null);
  assert.equal(delivery?.attempts, 0);
  assert.equal(delivery?.lastError, "email not configured");
});

test("EMAIL_PROVIDER=none leaves the outbox row without an error", async () => {
  const previous = process.env.EMAIL_PROVIDER;
  process.env.EMAIL_PROVIDER = "none";
  try {
    const created = await registerMember({ email: "none@example.com", username: "nonemail", password: "password-1" });
    assert.equal(created.ok, true);
    if (!created.ok) return;
    const response = await resetRequest("nonemail");
    assert.equal(response.status, 200);
    const delivery = await readLatestResetDelivery(created.memberId);
    assert.equal(delivery?.sentAt, null);
    assert.equal(delivery?.lastError, null);
  } finally {
    if (previous === undefined) delete process.env.EMAIL_PROVIDER;
    else process.env.EMAIL_PROVIDER = previous;
  }
});

test("reset requests are rate limited per identifier and per IP with the same response", async () => {
  const created = await registerMember({ email: "ken@example.com", username: "ken", password: "password-1" });
  assert.equal(created.ok, true);
  if (!created.ok) return;
  const countRows = async () =>
    (await db().select().from(passwordResetOutbox).where(eq(passwordResetOutbox.userId, created.memberId))).length;

  const first = await resetRequest("ken", "198.51.100.1");
  const second = await resetRequest("ken", "198.51.100.2");
  assert.equal(second.status, 200);
  assert.equal(await second.text(), await first.text());
  assert.equal(await countRows(), 1);

  clearResetRateLimits();
  for (let i = 0; i < 5; i += 1) await resetRequest(`stranger${i}@example.com`, "198.51.100.9");
  await resetRequest("ken", "198.51.100.9");
  assert.equal(await countRows(), 1);
  // A fresh identifier string for the same account is still limited per account.
  await resetRequest("ken@example.com", "198.51.100.10");
  assert.equal(await countRows(), 1);
});

test("username, email and case variants of one account share the per-account reset limit", async () => {
  const created = await registerMember({ email: "Barbara@Example.com", username: "barbara", password: "password-1" });
  assert.equal(created.ok, true);
  if (!created.ok) return;
  const countRows = async () =>
    (await db().select().from(passwordResetOutbox).where(eq(passwordResetOutbox.userId, created.memberId))).length;

  const first = await resetRequest("barbara", "198.51.100.20");
  const bodies = [await first.text()];
  for (const [variant, ip] of [["barbara@example.com", "198.51.100.21"], ["  BARBARA  ", "198.51.100.22"]]) {
    const response = await resetRequest(variant, ip);
    assert.equal(response.status, 200);
    bodies.push(await response.text());
  }
  assert.equal(await countRows(), 1);
  assert.equal(new Set(bodies).size, 1);

  // Unknown identifiers are limited on the normalized string and get the same body.
  const unknownA = await resetRequest("Ghost@Example.com", "198.51.100.30");
  const unknownB = await resetRequest(" ghost@example.com ", "198.51.100.31");
  assert.equal(await unknownA.text(), bodies[0]);
  assert.equal(await unknownB.text(), bodies[0]);
});

test("client IP uses only trusted proxies and the right-most untrusted X-Forwarded-For hop", () => {
  const req = (xff?: string, extra: Record<string, string> = {}) =>
    new Request(`${origin}/x`, { headers: { ...(xff ? { "x-forwarded-for": xff } : {}), ...extra } });
  const none = trustedProxies("");
  const one = trustedProxies(" 10.0.0.1 ");
  const two = trustedProxies("10.0.0.1,10.0.0.2");

  // Without TRUSTED_PROXY forwarded headers are ignored: one shared bucket.
  assert.equal(clientIp(req("198.51.100.5"), none), UNKNOWN_CLIENT);
  assert.equal(clientIp(req(undefined, { "x-real-ip": "198.51.100.5" }), none), UNKNOWN_CLIENT);

  // A spoofed left-most value is ignored; the hop our proxy appended wins.
  assert.equal(clientIp(req("6.6.6.6, 198.51.100.5, 10.0.0.1"), one), "198.51.100.5");
  assert.equal(clientIp(req("198.51.100.5"), one), "198.51.100.5");
  assert.equal(clientIp(req("6.6.6.6, 198.51.100.5, 10.0.0.2, 10.0.0.1"), two), "198.51.100.5");
  assert.equal(clientIp(req("::ffff:198.51.100.5, 10.0.0.1"), one), "198.51.100.5");
  assert.equal(clientIp(req("10.0.0.1"), one), UNKNOWN_CLIENT);
  assert.equal(clientIp(req(), one), UNKNOWN_CLIENT);
  assert.equal(clientIp(req(undefined, { "x-real-ip": "198.51.100.5" }), one), UNKNOWN_CLIENT);
  assert.equal(clientIp(new Headers({ "x-forwarded-for": "198.51.100.5, 10.0.0.1" }), one), "198.51.100.5");
});

test("spoofed X-Forwarded-For prefixes cannot dodge the per-IP limit", async () => {
  for (let i = 0; i < 5; i += 1) await resetRequest(`spoof${i}@example.com`, "198.51.100.40", `1.1.1.${i}, 198.51.100.40, ${TEST_PROXY}`);
  const created = await registerMember({ email: "mallory@example.com", username: "mallory", password: "password-1" });
  assert.equal(created.ok, true);
  if (!created.ok) return;
  await resetRequest("mallory", "198.51.100.40", `9.9.9.9, 198.51.100.40, ${TEST_PROXY}`);
  const rows = await db().select().from(passwordResetOutbox).where(eq(passwordResetOutbox.userId, created.memberId));
  assert.equal(rows.length, 0);
});

test("without TRUSTED_PROXY all requests share the unknown IP bucket", async () => {
  delete process.env.TRUSTED_PROXY;
  for (let i = 0; i < 5; i += 1) await resetRequest(`shared${i}@example.com`, `198.51.100.${50 + i}`);
  const created = await registerMember({ email: "oscar@example.com", username: "oscar", password: "password-1" });
  assert.equal(created.ok, true);
  if (!created.ok) return;
  await resetRequest("oscar", "198.51.100.99");
  const rows = await db().select().from(passwordResetOutbox).where(eq(passwordResetOutbox.userId, created.memberId));
  assert.equal(rows.length, 0);
});

test("the reset response does not wait for the email send; delivery is still recorded", async () => {
  const previousAppUrl = process.env.APP_URL;
  process.env.APP_URL = "https://choovie.test";
  let release!: () => void;
  const gate = new Promise<void>((resolve) => (release = resolve));
  const fake = new FakeEmailSender();
  const send = fake.send.bind(fake);
  fake.send = async (message) => {
    await gate;
    return send(message);
  };
  setEmailSender(fake);
  try {
    const created = await registerMember({ email: "turing@example.com", username: "turing", password: "password-1" });
    assert.equal(created.ok, true);
    if (!created.ok) return;
    const result = await requestPasswordReset("turing", { ip: "198.51.100.60" });
    assert.notEqual(result.delivery, null);
    // The call returned while the send is still blocked.
    assert.equal(fake.sent.length, 0);
    release();
    await waitForResetDeliveries();
    assert.equal(fake.sent.length, 1);
    const delivery = await readLatestResetDelivery(created.memberId);
    assert.equal(delivery?.sentAt instanceof Date, true);
    assert.equal(delivery?.attempts, 1);

    const unknown = await requestPasswordReset("nobody-here", { ip: "198.51.100.61" });
    assert.equal(unknown.delivery, null);
  } finally {
    release();
    if (previousAppUrl === undefined) delete process.env.APP_URL;
    else process.env.APP_URL = previousAppUrl;
  }
});
