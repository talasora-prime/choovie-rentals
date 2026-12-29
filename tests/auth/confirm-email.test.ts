// The link that proves an email address belongs to the member.
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { eq } from "drizzle-orm";
import { db } from "../../src/db";
import { emailOutbox, rateLimits, users } from "../../src/db/schema";
import { changeEmail } from "../../src/lib/account/details";
import { confirmEmail, confirmPath, readConfirmLink, sendConfirmLink } from "../../src/lib/auth/confirm-email";
import { registerMember } from "../../src/lib/auth/users";
import { setClockForTests } from "../../src/lib/clock";
import { setEmailSender, type EmailMessage } from "../../src/lib/email";
import { sendQueuedEmails } from "../../src/lib/mail/send";
import { emptyEverything, finish, migrateTestDatabase, person } from "../staff/fixtures";

const NOW = new Date("2027-02-01T16:00:00Z");
const token = (path: string) => /token=(.+)$/.exec(path)![1]!;
const confirmedAt = async (id: string) => (await db().select().from(users).where(eq(users.id, id)))[0]!.emailConfirmedAt;

before(migrateTestDatabase);
beforeEach(async () => {
  await emptyEverything();
  await db().delete(rateLimits);
  setClockForTests(NOW);
});
after(async () => {
  setEmailSender(undefined);
  delete process.env.EMAIL_DELIVERY;
  delete process.env.APP_URL;
  await finish();
});

test("the welcome email carries the link, staff never see it, and it confirms the address", async () => {
  process.env.EMAIL_DELIVERY = "live";
  process.env.APP_URL = "https://shop.test";
  const sent: EmailMessage[] = [];
  setEmailSender({ send: async (message) => { sent.push(message); return { ok: true, id: "1" }; } });
  const made = await registerMember({ email: "ada@example.com", password: "a good password" });
  assert.ok(made.ok);
  assert.equal(await confirmedAt(made.memberId), null);
  await sendQueuedEmails();
  const link = /Confirm my email: (https:\/\/shop\.test\/my-account\/confirm-email\?token=\S+)/.exec(sent[0]!.text!)![1]!;
  assert.ok(!JSON.stringify(await db().select().from(emailOutbox)).includes(token(link)));
  assert.equal(await confirmEmail(token(link)), true);
  assert.deepEqual(await confirmedAt(made.memberId), NOW);
  assert.equal(await confirmEmail(token(link)), true, "a second click is fine");
});

test("made-up, changed and old links do nothing", async () => {
  const [ada, ben] = [await person(), await person()];
  const good = token(confirmPath(ada.id, ada.email));
  const [id, ends, proof] = good.split(".") as [string, string, string];
  const wrong = ["", "x", `${ben.id}.${ends}.${proof}`, `${id}.${Number(ends) + 1}.${proof}`, `${id}.${ends}.${"A".repeat(43)}`, `${id}.${ends}`, `${"-".repeat(36)}.${ends}.${proof}`, token(confirmPath(ada.id, ben.email))];
  for (const bad of wrong) assert.equal(await readConfirmLink(bad), null, bad);
  setClockForTests(new Date(NOW.getTime() + 8 * 86_400_000));
  assert.equal(await confirmEmail(good), false);
  assert.equal(await confirmedAt(ada.id), null);
});

test("a new address must be confirmed again, and the old link is dead", async () => {
  const made = await registerMember({ email: "ada@example.com", password: "a good password" });
  assert.ok(made.ok);
  const old = token(confirmPath(made.memberId, "ada@example.com"));
  await confirmEmail(old);
  const kinds = async () => (await db().select().from(emailOutbox)).map(({ kind, toAddress }) => `${kind} ${toAddress}`).sort();
  assert.deepEqual(await changeEmail(made.memberId, { email: "ADA@example.com", currentPassword: "a good password" }), { ok: true });
  assert.notEqual(await confirmedAt(made.memberId), null, "the same address stays confirmed");
  assert.deepEqual(await changeEmail(made.memberId, { email: "ada.two@example.com", currentPassword: "a good password" }), { ok: true });
  assert.equal(await confirmedAt(made.memberId), null);
  assert.equal(await confirmEmail(old), false);
  assert.deepEqual(await kinds(), ["confirm_email ada.two@example.com", "welcome ada@example.com"]);
});

test("the link can be sent again, once a minute", async () => {
  const ada = await person();
  assert.equal(await sendConfirmLink(ada.id), true);
  assert.equal(await sendConfirmLink(ada.id), false);
  assert.equal((await db().select().from(emailOutbox)).length, 1);
  await confirmEmail(token(confirmPath(ada.id, ada.email)));
  setClockForTests(new Date(NOW.getTime() + 120_000));
  assert.equal(await sendConfirmLink(ada.id), true);
  assert.equal((await db().select().from(emailOutbox)).length, 1, "nothing to send any more");
});
