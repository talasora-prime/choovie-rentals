import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, beforeEach, test } from "node:test";
import { NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { decode } from "next-auth/jwt";
import { GET as authGet, POST as authPost } from "../../src/app/api/auth/[...nextauth]/route";
import { closeDb, db } from "../../src/db";
import { emailOutbox, endedLogins, passwordResetTokens, users } from "../../src/db/schema";
import { changeEmail, changePassword, saveName } from "../../src/lib/account/details";
import { memberOfSession } from "../../src/lib/account/member";
import { setClockForTests } from "../../src/lib/clock";
import { endLogin, forgetEndedLogins } from "../../src/lib/auth/ended-logins";
import { safeNextPath } from "../../src/lib/auth/next-path";
import { completePasswordReset, requestPasswordReset, resetLinkWorks, waitForResetDeliveries } from "../../src/lib/auth/reset";
import { BROWSER_SESSION_MAX_AGE_SECONDS, jwtMaxAgeSeconds, REMEMBER_MAX_AGE_SECONDS, rewriteSetCookie } from "../../src/lib/auth/session-duration";
import { authenticate, registerMember } from "../../src/lib/auth/users";
import { mailsOf } from "../support/shop";
import { readLatestResetPath } from "../support/reset";
import { emptyAccountTables, finishDatabase, migrateLoginDatabase } from "./db";

const origin = "http://127.0.0.1:3001";
const TEST_PROXY = "10.0.0.1";

before(() => migrateLoginDatabase());
beforeEach(async () => {
  await emptyAccountTables();
  setClockForTests(null);
  // Tests act as if a reverse proxy at TEST_PROXY adds the visitor's address.
  process.env.TRUSTED_PROXY = TEST_PROXY;
});
after(finishDatabase);

const from = (ip: string) => new Headers({ "x-forwarded-for": `${ip}, ${TEST_PROXY}` });

async function register(email = "ada@example.com", password = "password-1", displayName = "") {
  const result = await registerMember({ email, password, displayName });
  assert.ok(result.ok);
  return result.memberId;
}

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

async function signIn(identifier: string, password: string, remember = false, ip = "203.0.113.7") {
  const { token, jar } = await csrf();
  const response = await authPost(
    new NextRequest(`${origin}/api/auth/callback/credentials`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded", cookie: jar, "x-forwarded-for": `${ip}, ${TEST_PROXY}` },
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

test("a new member logs in with their email or the login name made from it", async () => {
  const id = await register("Dhan+qa@Example.com", "password-1", "  Named Person ");
  const [row] = await db().select().from(users).where(eq(users.id, id));
  assert.deepEqual([row!.email, row!.username, row!.name, row!.role], ["dhan+qa@example.com", "dhanqa", "Named Person", "member"]);
  assert.equal(row!.passwordHash!.includes("password-1"), false);
  for (const name of ["dhan+qa@example.com", " DHAN+QA@example.com ", "dhanqa", "DhanQA"]) assert.ok(await authenticate(name, "password-1"), name);
  assert.equal(await authenticate("Named Person", "password-1"), null);
  assert.deepEqual(await mailsOf(id), ["welcome"]);
});

test("registration says which field is wrong, and one email has one account", async () => {
  const bad = async (input: Parameters<typeof registerMember>[0]) => {
    const result = await registerMember(input);
    return result.ok ? "ok" : result.field;
  };
  assert.equal(await bad({ email: "ada", password: "password-1" }), "email");
  assert.equal(await bad({ email: "ada@example.com", password: "short" }), "password");
  assert.equal(await bad({ email: "ada@example.com", password: "password-1", displayName: "x".repeat(81) }), "displayName");
  const same = await Promise.all([bad({ email: "ada@example.com", password: "password-1" }), bad({ email: "ADA@example.com", password: "password-1" })]);
  assert.deepEqual(same.sort(), ["email", "ok"]);
  const names = await Promise.all([register("pat@one.example"), register("pat@two.example")]);
  assert.equal(new Set(names).size, 2);
  assert.deepEqual((await db().select({ username: users.username }).from(users)).map((row) => row.username).sort(), ["ada", "pat", "pat2"]);
});

test("control characters are dropped and never reach the database", async () => {
  await register("ada@example.com", "password-1", "A\u0000da");
  assert.equal((await db().select().from(users))[0]!.name, "Ada");
  assert.equal(await authenticate("no\u0000body", "password-1"), null);
  assert.equal((await registerMember({ email: "b\u0000@example.com", password: "password-1" })).ok, false);
});

test("a wrong password and an unknown name look the same and cost the same work", async () => {
  await register();
  const wrong = await signIn("ada", "wrong-password");
  const unknown = await signIn("nobody", "password-1");
  assert.equal(sessionCookie(wrong.response), undefined);
  assert.equal(sessionCookie(unknown.response), undefined);
  assert.equal(wrong.response.status, unknown.response.status);
  assert.equal(wrong.response.headers.get("location"), unknown.response.headers.get("location"));
  const time = async (name: string) => {
    const start = performance.now();
    for (let i = 0; i < 5; i += 1) await authenticate(name, "wrong-password");
    return performance.now() - start;
  };
  await time("ada");
  const [known, nobody] = [await time("ada"), await time("nobody")];
  assert.ok(nobody > known / 3 && nobody < known * 3, `${known} ms and ${nobody} ms`);
});

test("ten wrong passwords lock that name for that visitor, also through the Auth.js route", async () => {
  await register();
  for (let i = 0; i < 10; i += 1) await signIn("ada", "wrong-password");
  const locked = await signIn("ada", "password-1");
  assert.equal(sessionCookie(locked.response), undefined);
  assert.match(locked.response.headers.get("location") ?? "", /too_many/);
  assert.ok(sessionCookie((await signIn("ada", "password-1", false, "203.0.113.99")).response), "the member at home still gets in");
  setClockForTests(new Date(Date.now() + 16 * 60_000));
  assert.ok(sessionCookie((await signIn("ada", "password-1")).response), "after 15 minutes it is open again");
});

test("a right password forgets the wrong ones", async () => {
  await register();
  for (let round = 0; round < 3; round += 1) {
    for (let i = 0; i < 6; i += 1) await signIn("ada", "wrong-password");
    assert.ok(sessionCookie((await signIn("ada", "password-1")).response));
  }
});

test("one visitor can't open many accounts in an hour", async () => {
  const results = [];
  for (let i = 0; i < 12; i += 1) results.push((await registerMember({ email: `m${i}@example.com`, password: "password-1" }, from("198.51.100.7"))).ok);
  assert.equal(results.filter(Boolean).length, 10);
  assert.ok((await registerMember({ email: "other@example.com", password: "password-1" }, from("198.51.100.8"))).ok);
});

test("remember me sets a 30-day cookie", async () => {
  await registerMember({ email: "ada@example.com", password: "password-1" });
  const remembered = await signIn("ada", "password-1", true);
  const rememberedCookie = sessionCookie(remembered.response);
  assert.ok(rememberedCookie);
  assert.match(rememberedCookie, /Max-Age=2592000/);

  const browser = await signIn("ada", "password-1", false);
  const browserCookie = sessionCookie(browser.response);
  assert.ok(browserCookie);
  assert.equal(/expires=/i.test(browserCookie), false);
  assert.equal(/max-age=/i.test(browserCookie), false);
});

/** What the signed cookie in this jar says, the way src/auth.ts hands it to the site. */
async function loginOf(jar: string) {
  const value = jar.split("; ").filter((one) => one.startsWith("authjs.session-token=")).at(-1)!.split("=")[1];
  const token = (await decode({ token: value, secret: process.env.AUTH_SECRET!, salt: "authjs.session-token" }))!;
  return { id: token.sub!, version: token.version!, loginId: token.loginId!, ends: token.exp! };
}

test("log out ends this login, also in a copied cookie, and no other", async () => {
  const id = await register();
  const [phone, laptop] = [await loginOf((await signIn("ada", "password-1", true)).jar), await loginOf((await signIn("ada", "password-1")).jar)];
  assert.notEqual(phone.loginId, laptop.loginId);
  await endLogin(phone.loginId, phone.ends);
  await endLogin(phone.loginId, phone.ends);
  assert.equal(await memberOfSession(id, phone), null);
  assert.ok(await memberOfSession(id, laptop), "the other device stays logged in");
  assert.ok(await memberOfSession(id, await loginOf((await signIn("ada", "password-1")).jar)), "and a new login works");
});

test("a cookie from before logins had an id must log in again", async () => {
  const id = await register();
  assert.equal(await memberOfSession(id, { version: 0, loginId: "" }), null);
});

test("an ended login is remembered until its cookie has expired, for 12 hours and for 30 days", async () => {
  await register();
  for (const [remember, seconds] of [[false, BROWSER_SESSION_MAX_AGE_SECONDS], [true, REMEMBER_MAX_AGE_SECONDS]] as const) {
    const login = await loginOf((await signIn("ada", "password-1", remember)).jar);
    assert.ok(Math.abs(login.ends - Date.now() / 1000 - seconds) < 60);
    await endLogin(login.loginId, login.ends);
    await forgetEndedLogins(new Date(login.ends * 1000));
    assert.equal((await db().select().from(endedLogins)).length, 1, "still there at the last second");
    await forgetEndedLogins(new Date(login.ends * 1000 + 25 * 60 * 60_000));
    assert.equal((await db().select().from(endedLogins)).length, 0);
  }
});

test("without the database nobody is a member", async () => {
  const id = await register();
  const login = await loginOf((await signIn("ada", "password-1")).jar);
  const right = process.env.DATABASE_URL;
  await closeDb();
  process.env.DATABASE_URL = "postgres://nobody:nothing@127.0.0.1:1/choovie_test_down";
  try {
    await assert.rejects(memberOfSession(id, login), /Database select failed/);
    await assert.rejects(endLogin(login.loginId, login.ends), /Database insert failed/, "log out doesn't pretend either");
  } finally {
    await closeDb();
    process.env.DATABASE_URL = right;
  }
});

test("the Auth.js routes can't renew a login, or forget a cookie without ending its login", async () => {
  await register();
  const { jar } = await signIn("ada", "password-1", true);
  const { token, jar: full } = await csrf(jar);
  for (const path of ["session", "session/", "/session", "signout"]) {
    const url = `${origin}/api/auth/${path}`;
    const answers = [
      await authGet(new NextRequest(url, { headers: { cookie: full } })),
      await authPost(new NextRequest(url, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded", cookie: full }, body: new URLSearchParams({ csrfToken: token }) })),
    ];
    for (const answer of answers) {
      assert.equal(answer.status, 404, path);
      assert.deepEqual(answer.headers.getSetCookie(), [], path);
    }
  }
});

test("a new password ends every session, a changed name does not", async () => {
  const id = await register();
  const { jar } = await signIn("ada", "password-1", true);
  const login = await loginOf(jar);
  assert.deepEqual([login.id, login.version], [id, 0]);
  assert.ok(await memberOfSession(id, login));
  assert.ok((await saveName(id, "Ada L.")).ok);
  assert.ok(await memberOfSession(id, login));
  assert.ok((await changePassword(id, { currentPassword: "password-1", newPassword: "password-2" })).ok);
  assert.equal(await memberOfSession(id, login), null);
  assert.equal(await memberOfSession(id, { ...login, version: -1 }), null, "a session from before this rule");
  assert.equal(await authenticate("ada", "password-1"), null);
  assert.ok(await authenticate("ada", "password-2"));
});

test("email and password changes need the current password", async () => {
  const id = await register();
  await register("bey@example.com");
  const field = async (result: Promise<{ ok: boolean; field?: string }>) => (await result).field ?? "none";
  assert.equal(await field(changeEmail(id, { email: "new@example.com", currentPassword: "wrong" })), "currentPassword");
  assert.equal(await field(changeEmail(id, { email: "new@example.com", currentPassword: "" })), "currentPassword");
  assert.equal(await field(changeEmail(id, { email: "new", currentPassword: "password-1" })), "email");
  assert.equal(await field(changeEmail(id, { email: "BEY@example.com", currentPassword: "password-1" })), "email");
  assert.equal(await field(changePassword(id, { currentPassword: "wrong", newPassword: "password-2" })), "currentPassword");
  assert.equal(await field(changePassword(id, { currentPassword: "password-1", newPassword: "short" })), "newPassword");
  assert.ok((await changeEmail(id, { email: "New@example.com", currentPassword: "password-1" })).ok);
  assert.ok(await authenticate("new@example.com", "password-1"));
  for (let i = 0; i < 10; i += 1) await changeEmail(id, { email: "x@example.com", currentPassword: "wrong" });
  assert.equal((await changeEmail(id, { email: "x@example.com", currentPassword: "password-1" })).ok, false, "no guessing from an open session");
});

const tokenOf = (path: string | null) => new URL(path ?? "/", origin).searchParams.get("token") ?? "";

test("a reset link works once, for an hour, and logs out every device", async () => {
  const id = await register();
  await requestPasswordReset("ada", from("198.51.100.1"));
  const token = tokenOf(await readLatestResetPath(id));
  assert.ok(token.length > 40);
  assert.equal((await db().select().from(passwordResetTokens)).some((row) => row.tokenHash.includes(token)), false);
  const [mail] = await db().select().from(emailOutbox).where(eq(emailOutbox.kind, "password_reset"));
  assert.equal(mail!.toAddress, "ada@example.com");
  assert.equal(JSON.stringify(mail).includes(token), false, "the email queue never holds the link");

  assert.equal(await resetLinkWorks(token), true);
  assert.equal(await resetLinkWorks("made-up"), false);
  assert.deepEqual(await completePasswordReset(token, "short"), { ok: false, field: "password", error: "Use at least 8 characters." });
  const results = await Promise.all([completePasswordReset(token, "password-2"), completePasswordReset(token, "password-3")]);
  assert.equal(results.filter((result) => result.ok).length, 1);
  assert.equal(await resetLinkWorks(token), false);
  assert.equal(await authenticate("ada", "password-1"), null);
  assert.equal(await memberOfSession(id, { version: 0, loginId: randomUUID() }), null);

  setClockForTests(new Date(Date.now() + 2 * 60_000));
  await requestPasswordReset("ada", from("198.51.100.1"));
  const late = tokenOf(await readLatestResetPath(id));
  setClockForTests(new Date(Date.now() + 63 * 60_000));
  assert.equal(await resetLinkWorks(late), false);
  assert.equal((await completePasswordReset(late, "password-4")).ok, false);
});

test("an open reset link dies when the member changes the password or the email address", async () => {
  const id = await register();
  const link = async (minutes: number) => {
    setClockForTests(new Date(Date.now() + minutes * 60_000));
    await requestPasswordReset("ada", from("198.51.100.1"));
    return tokenOf(await readLatestResetPath(id));
  };
  const first = await link(0);
  assert.ok((await changeEmail(id, { email: "safe@example.com", currentPassword: "password-1" })).ok);
  assert.equal(await resetLinkWorks(first), false);
  const second = await link(2);
  assert.equal(await resetLinkWorks(second), true);
  assert.ok((await changePassword(id, { currentPassword: "password-1", newPassword: "password-2" })).ok);
  assert.equal(await resetLinkWorks(second), false);
});

test("asking for a reset never tells whether the account exists, and is limited", async () => {
  await register();
  const sent = async () => {
    await waitForResetDeliveries();
    return (await db().select().from(emailOutbox).where(eq(emailOutbox.kind, "password_reset"))).length;
  };
  // The answer is the same promise of nothing for everybody, before any lookup.
  assert.equal(await requestPasswordReset("nobody@example.com", from("198.51.100.1")), undefined);
  assert.equal(await requestPasswordReset("ada", from("198.51.100.1")), undefined);
  assert.equal(await sent(), 1);
  await requestPasswordReset("ADA@example.com ", from("198.51.100.2"));
  assert.equal(await sent(), 1, "one link a minute for one account, whatever the spelling");
  await register("bey@example.com");
  for (let i = 0; i < 5; i += 1) await requestPasswordReset(`stranger${i}`, from("198.51.100.9"));
  await requestPasswordReset("bey", from("198.51.100.9"));
  assert.equal(await sent(), 1, "five a minute for one visitor");
  await requestPasswordReset("bey", from("198.51.100.10"));
  assert.equal(await sent(), 2);
});

test("only our own pages pass as an address to go back to", () => {
  for (const good of ["/cart", "/subscribe/start?plan=infinite&code=20OFF", "/my-account/addresses#billing", "/product/a%20b"]) assert.equal(safeNextPath(good), good);
  const bad = [
    "//evil.com", "///evil.com", "/\\evil.com", "\\\\evil.com", "/\t/evil.com", "/\n/evil.com", "https://evil.com", "javascript:alert(1)", "evil.com", "",
    "/a/..//evil.com", "/./\\evil.com", "/api/auth/signout", "/API/cart", "/x/../api/queue", `/${"a".repeat(600)}`, null, undefined, 5, ["/cart"],
  ];
  for (const value of bad) assert.equal(safeNextPath(value, "/home"), "/home", String(value));
});
