import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { POST } from "../../src/app/api/contact/route";
import { db } from "../../src/db";
import { emailOutbox, rateLimits } from "../../src/db/schema";
import { setSessionMemberForTests } from "../../src/lib/account/member";
import { setClockForTests } from "../../src/lib/clock";
import { HONEYPOT, contactMessages } from "../../src/lib/contact-fields";
import { setEmailSender } from "../../src/lib/email";
import { SUPPORT_EMAIL } from "../../src/lib/support";
import { finishDatabase, migrateLoginDatabase } from "../auth/db";
import { deleteDisposableTarget } from "../disposable-target";
import { FakeEmailSender } from "../support/fake-email";
import { addMember, emptyShop, fromPage } from "../support/shop";

const ada = { name: "Ada Lovelace", email: "ada@example.com", question: "When does the next box ship?" };
const START = Date.parse("2027-01-05T18:00:00Z");
const mail = new FakeEmailSender();

before(() => migrateLoginDatabase());
beforeEach(async () => {
  await emptyShop();
  await deleteDisposableTarget(process.env.DATABASE_URL, async () => {
    await db().delete(emailOutbox);
    await db().delete(rateLimits);
  });
  setSessionMemberForTests(null);
  setClockForTests(new Date(START));
  mail.sent.length = 0;
  setEmailSender(mail);
});
after(async () => {
  setSessionMemberForTests(undefined);
  setClockForTests(null);
  setEmailSender(undefined);
  await finishDatabase();
});

const ask = (body: unknown, headers?: Record<string, string>) => POST(fromPage("/api/contact", "POST", body, headers));
const saved = () => db().select().from(emailOutbox);

test("a question is saved for staff, under an address that cannot exist, and no email leaves", async () => {
  const response = await ask({ ...ada, question: "  Line one\r\nLine two <b>  ", memberId: "00000000-0000-4000-8000-000000000000" });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { result: "saved", message: contactMessages.saved });
  const [row, ...more] = await saved();
  assert.equal(more.length, 0);
  assert.equal(row!.kind, "contact_copy");
  assert.equal(row!.toAddress, "staff@choovie.invalid");
  assert.equal(row!.memberId, null);
  assert.match(row!.dedupeKey, /^contact:[0-9a-f-]{36}$/);
  assert.deepEqual(row!.data, { name: ada.name, email: ada.email, question: "Line one\nLine two <b>" });
  assert.equal(mail.sent.length, 0);
});

test("a signed-in member is linked by the session, never by what the browser sends", async () => {
  const member = await addMember("ada");
  const other = await addMember("bey");
  setSessionMemberForTests(member);
  await ask({ ...ada, memberId: other });
  assert.deepEqual((await saved()).map((row) => row.memberId), [member]);
});

test("empty, malformed and too long questions are refused and not saved", async () => {
  const empty = await ask({ name: " ", email: "nope", question: "" });
  assert.equal(empty.status, 400);
  assert.deepEqual(Object.keys(((await empty.json()) as { errors: object }).errors), ["name", "email", "question"]);
  const long = (await (await ask({ name: "A".repeat(121), email: `${"a".repeat(250)}@b.co`, question: "Q".repeat(4001) })).json()) as { errors: Record<string, string> };
  assert.match(long.errors.name!, /120/);
  assert.match(long.errors.email!, /254/);
  assert.match(long.errors.question!, /4000/);
  for (const body of [null, [], "text", { ...ada, question: "Q".repeat(40_000) }, { ...ada, name: `Ada\r\nBcc: ${SUPPORT_EMAIL}` }]) {
    assert.equal((await ask(body)).status, 400);
  }
  assert.deepEqual(await saved(), []);
});

test("the browser cannot choose who receives the question", async () => {
  for (const key of ["to", "cc", "bcc", "from", "replyTo"]) assert.equal((await ask({ ...ada, [key]: SUPPORT_EMAIL })).status, 400, key);
  assert.deepEqual(await saved(), []);
});

test("another site cannot post here", async () => {
  for (const origin of ["https://evil.example", "null", ""]) assert.equal((await ask(ada, { origin })).status, 403);
  assert.deepEqual(await saved(), []);
});

test("a bot in the trap field gets the normal answer, but nothing is saved or counted", async () => {
  const response = await ask({ ...ada, [HONEYPOT]: "https://spam.example" });
  assert.equal(((await response.json()) as { result: string }).result, "saved");
  assert.deepEqual(await saved(), []);
  assert.deepEqual(await db().select().from(rateLimits), []);
});

test("one address may ask 3 times in 10 minutes, one visitor 10 times", async () => {
  const statuses = async (emails: string[]) => {
    const list: number[] = [];
    for (const email of emails) list.push((await ask({ ...ada, email })).status);
    return list;
  };
  assert.deepEqual(await statuses([ada.email, ada.email, ada.email, "ADA@example.com"]), [200, 200, 200, 429]);
  setClockForTests(new Date(START + 601_000));
  assert.deepEqual(await statuses([ada.email]), [200]);
  assert.deepEqual(await statuses(Array.from({ length: 10 }, (_, i) => `p${i}@example.com`)), [...Array(9).fill(200), 429]);
  assert.equal((await saved()).length, 13);
});

test("one visitor may ask 30 times in an hour", async () => {
  let ok = 0;
  for (let i = 0; i < 36; i += 1) {
    setClockForTests(new Date(START + Math.floor(i / 9) * 601_000));
    if ((await ask({ ...ada, email: `p${i}@example.com` })).status === 200) ok += 1;
  }
  assert.equal(ok, 30);
});

test("the plain form works without JavaScript and returns to the page", async () => {
  const send = (fields: Record<string, string>) =>
    POST(
      new Request("http://localhost:3000/api/contact", {
        method: "POST",
        headers: { host: "localhost:3000", origin: "http://localhost:3000", "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams(fields).toString(),
      }),
    );
  const good = await send({ ...ada, [HONEYPOT]: "" });
  assert.deepEqual([good.status, good.headers.get("location")], [303, "/faq?contact=saved#contact"]);
  assert.equal((await send({ ...ada, email: "nope" })).headers.get("location"), "/faq?contact=invalid#contact");
  assert.equal((await saved()).length, 1);
});

test("a failing database gives a clear answer and keeps the question out of the log", async (t) => {
  const log = t.mock.method(console, "error", () => {});
  setSessionMemberForTests("not-a-uuid");
  const response = await ask(ada);
  assert.equal(response.status, 500);
  assert.deepEqual(await response.json(), { result: "failed", message: contactMessages.failed });
  assert.doesNotMatch(JSON.stringify(log.mock.calls.map((call) => call.arguments)), /Ada|ada@|next box/);
});
