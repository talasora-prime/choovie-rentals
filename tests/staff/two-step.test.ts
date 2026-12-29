// Two-step login for staff, and the page where an admin says who works here.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, beforeEach, test } from "node:test";
import { eq } from "drizzle-orm";
import { db } from "../../src/db";
import { rateLimits, staffSecondSteps, staffTwoStep, users } from "../../src/db/schema";
import { forgetEndedLogins } from "../../src/lib/auth/ended-logins";
import { completePasswordReset, resetLinkWorks } from "../../src/lib/auth/reset";
import { base32, codeFor, matchingStep, stepAt } from "../../src/lib/auth/totp";
import { authenticate } from "../../src/lib/auth/users";
import { now, setClockForTests } from "../../src/lib/clock";
import { currentStaff, loginEnded, requireStaff, setStaffSessionForTests, staffLogin, type StaffMember } from "../../src/lib/staff/access";
import { resetTwoStepByEmail } from "../../src/lib/staff/make-staff";
import { addStaff, changeRole, listTeam, newStaffLink, removeStaff, resetTwoStep } from "../../src/lib/staff/team";
import { confirmTwoStep, passSecondStep, readTwoStep, startTwoStep, stopTwoStep } from "../../src/lib/staff/two-step";
import { audits, emptyEverything, finish, migrateTestDatabase, person } from "./fixtures";

const NOW = "2027-02-01T16:00:00Z";
const later = (seconds: number) => setClockForTests(new Date(new Date(NOW).getTime() + seconds * 1000));
before(migrateTestDatabase);
beforeEach(async () => {
  await emptyEverything();
  await db().delete(rateLimits);
  setClockForTests(NOW);
  process.env.APP_URL = "https://shop.test";
});
after(async () => {
  delete process.env.APP_URL;
  setStaffSessionForTests(undefined);
  await finish();
});

const unbase32 = (text: string) => {
  const bits = [...text].map((letter) => "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567".indexOf(letter).toString(2).padStart(5, "0")).join("");
  return Buffer.from(bits.match(/.{8}/g)!.map((byte) => parseInt(byte, 2)));
};
const goesTo = async (run: () => Promise<unknown>) => run().then(() => "in", (error: { digest?: string }) => String(error.digest).split(";").find((part) => /^\/|^404$/.test(part)));
const asActor = (row: { id: string; email: string; name: string | null; role: string }): StaffMember => ({ id: row.id, email: row.email, name: row.name!, role: row.role as "admin" });

/** Two-step login switched on in one login. Gives the key and the spare codes. */
async function switchedOn(member: { id: string; email: string }, loginId = randomUUID()) {
  setStaffSessionForTests(member.id, "/staff/fees", loginId);
  assert.deepEqual(await startTwoStep(member.id), { ok: true });
  const state = await readTwoStep(member);
  assert.ok(state.state === "setup");
  const key = unbase32(state.key);
  const done = await confirmTwoStep((await staffLogin())!.login, codeFor(key, stepAt(now())));
  assert.ok(done.ok && done.spareCodes);
  return { key, spare: done.spareCodes, state, loginId };
}

test("the codes are the ones of RFC 6238", () => {
  const secret = Buffer.from("12345678901234567890");
  for (const [seconds, code] of [[59, "287082"], [1111111109, "081804"], [1234567890, "005924"], [2000000000, "279037"]] as const) assert.equal(codeFor(secret, Math.floor(seconds / 30)), code);
  assert.equal(base32(secret), "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ");
  const at = new Date(1_111_111_109_000);
  assert.deepEqual([-30_000, 0, 30_000, 60_000, -60_000].map((off) => matchingStep(secret, "081804", new Date(at.getTime() + off)) !== null), [true, true, true, false, false]);
  for (const bad of ["", "08180", "0818040", "08180a", "081805"]) assert.equal(matchingStep(secret, bad, at), null);
});

test("switched on, every other login needs a code before any page or action opens", async () => {
  const ada = await person("staff");
  const { key, state, loginId } = await switchedOn(ada);
  assert.match(state.uri, /^otpauth:\/\/totp\/Choovie%20Rentals:staff\d+%40example\.com\?secret=[A-Z2-7]{32}&issuer=Choovie%20Rentals$/);
  const [row] = await db().select().from(staffTwoStep);
  assert.ok(!JSON.stringify(row).includes(state.key), "the key is not readable in the database");
  assert.equal(await goesTo(requireStaff), "in", "the login that set it up goes on");

  const other = randomUUID();
  setStaffSessionForTests(ada.id, "/staff/fees", other);
  assert.equal(await goesTo(requireStaff), "/my-account/staff-code?next=%2Fstaff%2Ffees");
  assert.equal(await currentStaff(), null);
  assert.equal((await loginEnded())?.link.href, "/my-account/staff-code?next=%2Fstaff%2Ffees");
  const { login } = (await staffLogin())!;
  assert.equal((await passSecondStep(login, "000000")).ok, false);
  assert.equal((await passSecondStep(login, codeFor(key, stepAt(now())))).ok, false, "the code that switched it on does not work twice");
  assert.equal(await goesTo(requireStaff), "/my-account/staff-code?next=%2Fstaff%2Ffees");
  later(60);
  const code = codeFor(key, stepAt(now()));
  const both = await Promise.all([passSecondStep(login, `${code.slice(0, 3)} ${code.slice(3)}`), passSecondStep(login, code)]);
  assert.deepEqual(both.map(({ ok }) => ok).sort(), [false, true], "one code, one login");
  assert.equal(await goesTo(requireStaff), "in");
  assert.equal(await loginEnded(), null);
  // A login without an id, or somebody else's id, never counts as passed.
  setStaffSessionForTests(ada.id, "/staff");
  assert.equal(await currentStaff(), null);
  const ben = await person("staff");
  await switchedOn(ben);
  setStaffSessionForTests(ben.id, "/staff", loginId);
  assert.equal(await currentStaff(), null);
});

test("an unfinished set-up asks for nothing, and a new one replaces it", async () => {
  const ada = await person("staff");
  await startTwoStep(ada.id);
  const first = await readTwoStep(ada);
  await startTwoStep(ada.id);
  const second = await readTwoStep(ada);
  assert.ok(first.state === "setup" && second.state === "setup" && first.key !== second.key);
  setStaffSessionForTests(ada.id, "/staff", randomUUID());
  assert.equal(await goesTo(requireStaff), "in");
  assert.equal((await confirmTwoStep((await staffLogin())!.login, codeFor(unbase32(first.key), stepAt(now())))).ok, false);
});

test("a spare code works once, and switching off needs a code", async () => {
  const ada = await person("staff");
  const { key, spare } = await switchedOn(ada);
  assert.equal(new Set(spare).size, 8);
  assert.equal((await startTwoStep(ada.id)).ok, false, "a new key does not go around the old one");
  setStaffSessionForTests(ada.id, "/staff", randomUUID());
  const { login } = (await staffLogin())!;
  assert.equal((await passSecondStep(login, spare[0]!.toLowerCase())).ok, true);
  assert.equal((await passSecondStep(login, spare[0]!)).ok, false);
  assert.deepEqual(await readTwoStep(ada).then((state) => state.state === "on" && state.spareLeft), 7);
  assert.equal((await stopTwoStep(ada.id, "123456")).ok, false);
  later(60);
  assert.equal((await stopTwoStep(ada.id, codeFor(key, stepAt(now())))).ok, true);
  setStaffSessionForTests(ada.id, "/staff", randomUUID());
  assert.equal(await goesTo(requireStaff), "in");
  assert.deepEqual([(await audits("staff.two_step_on")).length, (await audits("staff.two_step_off")).length], [1, 1]);
});

test("guessing stops after ten tries, also with the right code", async () => {
  const ada = await person("staff");
  const { key } = await switchedOn(ada);
  setStaffSessionForTests(ada.id, "/staff", randomUUID());
  const { login } = (await staffLogin())!;
  for (let i = 0; i < 10; i += 1) await passSecondStep(login, "00000X");
  later(60);
  assert.match(((await passSecondStep(login, codeFor(key, stepAt(now())))) as { message: string }).message, /Too many tries/);
  later(16 * 60);
  assert.equal((await passSecondStep(login, codeFor(key, stepAt(now())))).ok, true);
});

test("with another AUTH_SECRET no code fits, and the command line opens the door again", async () => {
  const ada = await person("admin");
  const { key } = await switchedOn(ada);
  const secret = process.env.AUTH_SECRET;
  process.env.AUTH_SECRET = "another secret";
  later(60);
  setStaffSessionForTests(ada.id, "/staff", randomUUID());
  assert.equal((await passSecondStep((await staffLogin())!.login, codeFor(key, stepAt(now())))).ok, false);
  process.env.AUTH_SECRET = secret;
  assert.equal(await resetTwoStepByEmail(ada.email), true);
  assert.equal(await resetTwoStepByEmail(ada.email), false);
  assert.equal(await goesTo(requireStaff), "in");
});

test("the daily job drops passed logins that have ended", async () => {
  const ada = await person("staff");
  await db().insert(staffSecondSteps).values([{ loginId: randomUUID(), memberId: ada.id, endsAt: new Date("2027-01-01T00:00:00Z") }, { loginId: randomUUID(), memberId: ada.id, endsAt: new Date("2027-03-01T00:00:00Z") }]);
  await forgetEndedLogins(now());
  assert.equal((await db().select().from(staffSecondSteps)).length, 1);
});

const tokenOf = (answer: { copy?: string }) => /^https:\/\/shop\.test\/my-account\/reset\?token=([\w-]{43})$/.exec(answer.copy ?? "")![1]!;

test("an admin adds somebody, and only the link opens the account", async () => {
  const boss = asActor(await person("admin"));
  const added = await addStaff(boss, { email: " New@Example.com ", name: "Nia", role: "staff" });
  assert.equal(added.ok, true);
  assert.ok(!added.message.includes("token"));
  assert.deepEqual((await listTeam()).map(({ name, role, twoStep, hasPassword }) => [name, role, twoStep, hasPassword]), [[boss.name, "admin", false, true], ["Nia", "staff", false, false]]);
  later(2 * 24 * 3600);
  assert.deepEqual(await completePasswordReset(tokenOf(added), "a good password"), { ok: true });
  assert.equal((await authenticate("new@example.com", "a good password"))?.role, "staff");
  assert.equal(await resetLinkWorks(tokenOf(added)), false);
  assert.equal((await addStaff(boss, { email: "new@example.com", name: "", role: "staff" })).ok, false);
  for (const wrong of [{ email: "nobody", role: "staff" }, { email: "x@example.com", role: "member" }, { email: "x@example.com", role: "" }]) assert.equal((await addStaff(boss, { name: "", ...wrong })).ok, false);
  assert.ok(!JSON.stringify(await audits("staff.made")).includes("token"));
  const old = await newStaffLink(boss, (await listTeam())[1]!.id);
  const fresh = await newStaffLink(boss, (await listTeam())[1]!.id);
  assert.deepEqual([await resetLinkWorks(tokenOf(old)), await resetLinkWorks(tokenOf(fresh))], [false, true]);
  later(6 * 24 * 3600);
  assert.equal(await resetLinkWorks(tokenOf(fresh)), false);
});

test("an account somebody made before with that address loses its password and its logins", async () => {
  const boss = asActor(await person("admin"));
  const stranger = await person("member", "new@example.com");
  const added = await addStaff(boss, { email: "new@example.com", name: "", role: "admin" });
  assert.match(added.message, /old password stopped working/);
  const [row] = await db().select().from(users).where(eq(users.id, stranger.id));
  assert.deepEqual([row!.role, row!.passwordHash, row!.sessionVersion], ["admin", null, stranger.sessionVersion + 1]);
});

test("nobody changes their own row, staff change nobody, and one admin always stays", async () => {
  const [ada, ben, sam] = [await person("admin"), await person("admin"), await person("staff")];
  const member = await person();
  for (const actor of [asActor(sam), asActor(member)]) {
    for (const answer of [await addStaff(actor, { email: "x@example.com", name: "", role: "admin" }), await changeRole(actor, { memberId: sam.id, role: "admin" }), await removeStaff(actor, ada.id), await newStaffLink(actor, ada.id), await resetTwoStep(actor, ada.id)]) assert.equal(answer.ok, false);
  }
  assert.equal((await removeStaff(asActor(ada), ada.id)).ok, false);
  assert.equal((await changeRole(asActor(ada), { memberId: ada.id, role: "staff" })).ok, false);
  for (const id of [member.id, "nonsense", randomUUID()]) assert.equal((await removeStaff(asActor(ada), id)).ok, false);
  const both = await Promise.all([removeStaff(asActor(ada), ben.id), removeStaff(asActor(ben), ada.id)]);
  assert.deepEqual(both.map(({ ok }) => ok).sort(), [false, true]);
  assert.equal((await listTeam()).filter(({ role }) => role === "admin").length, 1);
});

test("removing somebody closes the staff area at once and keeps the member", async () => {
  const boss = asActor(await person("admin"));
  const sam = await person("staff");
  const { loginId } = await switchedOn(sam);
  assert.equal((await changeRole(boss, { memberId: sam.id, role: "admin" })).ok, true);
  assert.equal((await removeStaff(boss, sam.id)).ok, true);
  setStaffSessionForTests(sam.id, "/staff", loginId);
  assert.equal(await currentStaff(), null);
  const [row] = await db().select().from(users).where(eq(users.id, sam.id));
  assert.deepEqual([row!.role, row!.sessionVersion, row!.passwordHash], ["member", 1, sam.passwordHash]);
  assert.equal((await db().select().from(staffTwoStep)).length, 0);
});

test("a lost phone: an admin resets the second step and every login ends", async () => {
  const boss = asActor(await person("admin"));
  const sam = await person("staff");
  assert.equal((await resetTwoStep(boss, sam.id)).ok, false);
  await switchedOn(sam);
  assert.equal((await resetTwoStep(boss, sam.id)).ok, true);
  const [row] = await db().select().from(users).where(eq(users.id, sam.id));
  assert.equal(row!.sessionVersion, 1);
  setStaffSessionForTests(sam.id, "/staff", randomUUID());
  assert.equal(await goesTo(requireStaff), "in");
});
