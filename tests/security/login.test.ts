// Security review: guessing passwords, and keeping a member out of their own account.
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { allowLogin, forgetLoginTries, rememberHome } from "../../src/lib/auth/limits";
import { completePasswordReset, storeResetLink } from "../../src/lib/auth/reset";
import { authenticate, registerMember } from "../../src/lib/auth/users";
import { setClockForTests } from "../../src/lib/clock";
import { emptyAccountTables, finishDatabase, migrateLoginDatabase } from "../auth/db";

const PROXY = "10.0.0.1";
const from = (ip: string) => new Headers({ "x-forwarded-for": `${ip}, ${PROXY}` });

before(() => migrateLoginDatabase());
beforeEach(async () => {
  await emptyAccountTables();
  setClockForTests("2027-02-10T16:00:00Z");
  process.env.TRUSTED_PROXY = PROXY;
  const made = await registerMember({ email: "ada@example.com", password: "right password" });
  assert.ok(made.ok);
});
after(async () => {
  setClockForTests(null);
  delete process.env.TRUSTED_PROXY;
  await finishDatabase();
});

/** What src/auth.ts does with one login. */
async function logIn(name: string, password: string, ip: string): Promise<"in" | "wrong" | "too many"> {
  if (!(await allowLogin(name, from(ip)))) return "too many";
  const member = await authenticate(name, password);
  if (!member) return "wrong";
  await forgetLoginTries(name, from(ip));
  await rememberHome(member, from(ip));
  return "in";
}

test("characters that are dropped from a name don't give new tries", async () => {
  // Every one of these names finds Ada, so all of them must count as Ada.
  const spellings = Array.from({ length: 15 }, (_, i) => `ada${"\u0001".repeat(i)}@example.com`);
  assert.ok(await authenticate(spellings[5]!, "right password"), "the spelling finds the account");
  const answers = [];
  for (const name of spellings) answers.push(await logIn(name, "a guess", "198.51.100.1"));
  assert.equal(answers.filter((answer) => answer === "wrong").length, 10, "ten guesses, whatever the spelling");
});

/** Tries for one name from many addresses, more than the site accepts in an hour. */
async function attack(name: string) {
  for (let i = 0; i < 110; i += 1) await allowLogin(name, from(`203.0.113.${i % 20}`));
}

test("a stranger with many addresses can't keep a member out of a place they logged in from before", async () => {
  assert.equal(await logIn("ada@example.com", "right password", "198.51.100.7"), "in");
  setClockForTests("2027-02-20T16:00:00Z");
  await attack("ada@example.com");
  assert.equal(await logIn("ada@example.com", "a guess", "203.0.113.200"), "too many", "a new address is still refused");
  assert.equal(await logIn("ada@example.com", "right password", "198.51.100.7"), "in", "the member at home");
});

test("a known place has a limit of its own, and is known for that member only", async () => {
  assert.equal(await logIn("ada@example.com", "right password", "198.51.100.7"), "in");
  assert.ok((await registerMember({ email: "bey@example.com", password: "right password" })).ok);
  await attack("bey@example.com");
  assert.equal(await logIn("bey@example.com", "right password", "198.51.100.7"), "too many");
  const answers = [];
  for (let i = 0; i < 12; i += 1) answers.push(await logIn("ada@example.com", "a guess", "198.51.100.7"));
  assert.deepEqual([answers.filter((answer) => answer === "wrong").length, answers.at(-1)], [10, "too many"]);
});

test("whoever sets a new password through the emailed link gets in from there, also under attack", async () => {
  await attack("ada@example.com");
  assert.equal(await logIn("ada@example.com", "right password", "198.51.100.8"), "too many");
  const member = (await authenticate("ada", "right password"))!;
  await storeResetLink(member, "emailed-link");
  assert.ok((await completePasswordReset("emailed-link", "a new password", from("198.51.100.8"))).ok);
  assert.equal(await logIn("ada@example.com", "a new password", "198.51.100.8"), "in");
});
