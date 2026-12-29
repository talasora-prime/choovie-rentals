import assert from "node:assert/strict";
import { after, afterEach, before, beforeEach, test } from "node:test";
import { eq } from "drizzle-orm";
import { db } from "../../src/db";
import { emailOutbox, passwordResetOutbox } from "../../src/db/schema";
import { setClockForTests } from "../../src/lib/clock";
import { setEmailSender, type EmailSender } from "../../src/lib/email";
import { refusedRecipient } from "../../src/lib/email/recipient";
import { ResendSender } from "../../src/lib/email/resend";
import { SmtpSender } from "../../src/lib/email/smtp";
import { renderEmail } from "../../src/lib/mail/render";
import { MAX_ATTEMPTS, sendAgain, sendQueuedEmails } from "../../src/lib/mail/send";
import { queueEmail } from "../../src/lib/outbox";
import { EMAIL_KINDS, type EmailKind } from "../../src/lib/rentals/types";
import { FakeEmailSender } from "../support/fake-email";
import { emptyEverything, finish, migrateTestDatabase, person, secondDatabase } from "./fixtures";

const START = "2027-02-01T16:00:00Z";
let sender: FakeEmailSender;
const saved = { live: process.env.EMAIL_DELIVERY, url: process.env.APP_URL };

before(migrateTestDatabase);
beforeEach(async () => {
  await emptyEverything();
  setClockForTests(START);
  sender = new FakeEmailSender();
  setEmailSender(sender);
  process.env.APP_URL = "https://choovie.example";
  delete process.env.EMAIL_DELIVERY;
});
afterEach(() => {
  setEmailSender(undefined);
  for (const [key, value] of [["EMAIL_DELIVERY", saved.live], ["APP_URL", saved.url]] as const) value === undefined ? delete process.env[key] : (process.env[key] = value);
});
after(finish);

const discs = [{ name: "Mission: Impossible <b>&</b> \"Friends\"", format: "Blu-Ray" }];
const DATA: Record<EmailKind, Record<string, unknown>> = {
  welcome: { name: "Ada" },
  confirm_email: {},
  password_reset: { outboxId: "22222222-2222-4222-8222-222222222222" },
  subscription_started: { planName: "Cinematic Gold", amountCents: 3999, periodEnd: "2027-03-01T12:00:00.000Z" },
  subscription_changed: { planName: "Cinematic Gold", amountCents: 4999, periodEnd: "2027-03-01T12:00:00.000Z" },
  subscription_ending: { planName: "Cinematic Gold", amountCents: 4999, periodEnd: "2027-03-01T12:00:00.000Z" },
  payment_failed: { planName: "Cinematic Gold", amountCents: 4999, due: "2027-03-01T12:00:00.000Z", reason: "Your card was declined. Check the details or use another card.", nextTry: "2027-03-02" },
  payment_refunded: { amountCents: 1000, paidCents: 4999, description: "Cinematic Gold, monthly plan" },
  order_waiting: { boxNumber: 12, orderId: "x", discs },
  order_preparing: { boxNumber: 12, orderId: "x", discs },
  single_declined: { boxNumber: 12, reason: "The box leaves tomorrow <b>anyway</b>" },
  disc_left_out: { boxNumber: 12, discs, reason: "Our last copy is missing" },
  box_shipped: { boxNumber: 12, trackingNumber: "9400100000000000000001", service: "priority", discs, hasWindow: true },
  return_reminder: { boxNumber: 12, dueDay: "2027-03-03" },
  return_overdue: { boxNumber: 12, dueDay: "2027-03-03" },
  label_fee_notice: { boxNumber: 12, amountCents: 700, discs },
  purchase_notice: { boxNumber: 12, amountCents: 4998, discs },
  damage_notice: { boxNumber: 12, amountCents: 1999, discs },
  items_returned: { boxNumber: 12, discs },
  contact_copy: { name: "Ada", email: "ada@example.com", question: "Is <script>alert(1)</script> safe?" },
};

async function queue(kind: EmailKind = "return_reminder", to?: string, data = DATA[kind]) {
  const member = await person("member", to);
  await queueEmail(db(), { kind, to: member.email, memberId: member.id, dedupeKey: `${kind}:${member.id}`, data, at: new Date(START) });
  const [row] = await db().select().from(emailOutbox).where(eq(emailOutbox.memberId, member.id));
  return { member, id: row!.id };
}
const read = async (id: string) => (await db().select().from(emailOutbox).where(eq(emailOutbox.id, id)))[0]!;

test("every kind has a subject, plain text and safe HTML, and says nothing the rules do not", () => {
  for (const kind of EMAIL_KINDS) {
    const mail = renderEmail(kind, DATA[kind]);
    assert.ok(mail.subject.length > 5 && mail.subject.length < 90, `${kind}: ${mail.subject}`);
    assert.doesNotMatch(mail.subject, /\n/);
    assert.ok(mail.text.length > 60, kind);
    assert.match(mail.html, /^<!doctype html>/);
    for (const text of [mail.text, mail.html, mail.subject]) {
      assert.doesNotMatch(text, /undefined|null|NaN|\[object|Invalid Date/, kind);
      assert.doesNotMatch(text, /no late fee|no due date|as long as you like|\$0\.01|sample|demo|placeholder|bubble mailer|!(?!doctype)/i, kind);
    }
    assert.doesNotMatch(mail.html, /<b>&<\/b>|<script/, kind);
  }
});

test("the failed payment email leads to the card and to paying now", () => {
  const { text } = renderEmail("payment_failed", DATA.payment_failed);
  assert.match(text, /Change your card: https:\/\/choovie\.example\/my-account\/payment-methods\/add\//);
  assert.match(text, /Pay now: https:\/\/choovie\.example\/my-account\/subscriptions\//);
});

test("missing values never break an email", () => {
  for (const kind of EMAIL_KINDS) assert.ok(renderEmail(kind, {}).text, kind);
  assert.throws(() => renderEmail("surprise", {}), /no template/);
});

test("the facts of the return rules are in the emails", () => {
  const shipped = renderEmail("box_shipped", DATA.box_shipped).text;
  assert.match(shipped, /within 21 days of delivery/);
  assert.match(shipped, /9400100000000000000001/);
  assert.match(shipped, /Priority Mail, 1-3 business days/);
  assert.match(shipped, /Mission: Impossible <b>&<\/b> "Friends" \(Blu-ray\)/);
  assert.doesNotMatch(renderEmail("box_shipped", { ...DATA.box_shipped, hasWindow: false }).text, /21 days/);
  assert.match(renderEmail("return_reminder", DATA.return_reminder).subject, /March 3, 2027/);
  const overdue = renderEmail("return_overdue", DATA.return_overdue).text;
  assert.match(overdue, /day 28 .*\$7\.00/);
  assert.match(overdue, /day 60/);
  const priced = renderEmail("purchase_notice", { boxNumber: 12, amountCents: 5498, discs: [{ name: "Heat", format: "4K UHD", cents: 2999 }, { name: "Alien", format: "DVD", cents: 2499 }] }).text;
  for (const line of [/Heat \(4K UHD\), \$29\.99/, /Alien \(DVD\), \$24\.99/, /Replacement cost in all: \$54\.98/]) assert.match(priced, line);
  assert.match(renderEmail("order_waiting", DATA.order_waiting).text, /open My Account and choose "Ask us to ship order 1 alone"/);
  for (const kind of ["return_reminder", "return_overdue"] as const) assert.match(renderEmail(kind, DATA[kind]).text, /lost the label or the box\? Email customersupport@choovierentals\.com/i);
  for (const kind of ["label_fee_notice", "purchase_notice", "damage_notice"] as const) assert.match(renderEmail(kind, DATA[kind]).text, /24 hours after this email at the earliest/);
});

test("on the preview site every email is held, whatever is set up", async () => {
  const { id } = await queue();
  for (const value of [undefined, "", "LIVE", "true", "test"]) {
    if (value === undefined) delete process.env.EMAIL_DELIVERY;
    else process.env.EMAIL_DELIVERY = value;
    await sendQueuedEmails();
  }
  assert.equal((await read(id)).status, "held");
  assert.equal(sender.sent.length, 0);
});

test("held emails do not leave when the site goes live later", async () => {
  await queue();
  await sendQueuedEmails();
  process.env.EMAIL_DELIVERY = "live";
  await sendQueuedEmails();
  assert.equal(sender.sent.length, 0);
});

test("live: sent once, with a stable key, also with two senders at the same moment", async () => {
  process.env.EMAIL_DELIVERY = "live";
  const second = secondDatabase();
  try {
    const { member, id } = await queue();
    await Promise.all([sendQueuedEmails(), sendQueuedEmails(second.database)]);
    await sendQueuedEmails();
    assert.equal(sender.sent.length, 1);
    assert.deepEqual([sender.sent[0]!.to, sender.sent[0]!.idempotencyKey], [member.email, `outbox/${id}`]);
    const row = await read(id);
    assert.equal(row.status, "sent");
    assert.equal(row.sentAt!.toISOString(), new Date(START).toISOString());
  } finally {
    await second.close();
  }
});

test("Choovie's own mailboxes are refused, even when live", async () => {
  process.env.EMAIL_DELIVERY = "live";
  const addresses = ["customersupport@choovierentals.com", "Owner@ChoovieRentals.COM", "a@mail.choovierentals.com"];
  for (const address of addresses) {
    const { id } = await queue("welcome", address);
    await sendQueuedEmails();
    const row = await read(id);
    assert.deepEqual([row.status, row.lastError], ["held", "Email to choovierentals.com is not allowed."], address);
  }
  assert.equal(sender.sent.length, 0);
  for (const bad of ["a@choovierentals.com.", "x@y.com, a@choovierentals.com", "Ada <a@choovierentals.com>", "nobody"]) assert.ok(refusedRecipient(bad), bad);
  assert.equal(refusedRecipient("ada@notchoovierentals.com"), null);
  const message = { to: "customersupport@choovierentals.com", subject: "x", text: "x", html: "x" };
  const real: EmailSender[] = [new ResendSender("re_not_a_key", "a@example.com"), new SmtpSender({ host: "127.0.0.1", port: 1, secure: false, user: "u", pass: "p", from: "a@example.com" })];
  for (const one of real) assert.deepEqual(await one.send(message), { ok: false, error: "Email to choovierentals.com is not allowed." });
});

test("a provider error is tried again later, up to a limit, and staff can put it back", async () => {
  process.env.EMAIL_DELIVERY = "live";
  const { id } = await queue();
  sender.failWith = "smtp down token=abc123secret";
  await sendQueuedEmails();
  assert.deepEqual([(await read(id)).status, (await read(id)).attempts], ["queued", 1]);
  await sendQueuedEmails();
  assert.equal((await read(id)).attempts, 1, "not again in the same minute");
  for (let i = 0; i < 40; i += 1) {
    setClockForTests(new Date(Date.parse(START) + i * 15 * 60_000));
    await sendQueuedEmails();
  }
  const failed = await read(id);
  assert.deepEqual([failed.status, failed.attempts], ["failed", MAX_ATTEMPTS]);
  assert.doesNotMatch(failed.lastError!, /abc123secret/);
  sender.failWith = null;
  assert.ok(await sendAgain({ id: null }, id));
  await sendQueuedEmails();
  assert.equal((await read(id)).status, "sent");
  assert.ok(!(await sendAgain({ id: null }, id)));
});

test("live without a provider: the email waits and costs no attempt", async () => {
  process.env.EMAIL_DELIVERY = "live";
  setEmailSender(null);
  const { id } = await queue();
  await sendQueuedEmails();
  assert.deepEqual([(await read(id)).status, (await read(id)).attempts], ["queued", 0]);
});

async function resetMail(createdAt = new Date(START)) {
  const member = await person();
  const [reset] = await db().insert(passwordResetOutbox).values({ userId: member.id, resetPath: "/my-account/reset?token=VERYSECRET", createdAt }).returning();
  await queueEmail(db(), { kind: "password_reset", to: member.email, memberId: member.id, dedupeKey: `password_reset:${reset!.id}`, data: { outboxId: reset!.id }, at: new Date(START) });
  const [row] = await db().select().from(emailOutbox).where(eq(emailOutbox.memberId, member.id));
  return { member, reset: reset!, id: row!.id };
}

test("the password link is in the email to the member and nowhere staff can read", async () => {
  process.env.EMAIL_DELIVERY = "live";
  const { id, reset } = await resetMail();
  const row = await read(id);
  const preview = renderEmail(row.kind, row.data as Record<string, unknown>);
  for (const text of [preview.text, preview.html, JSON.stringify(row)]) assert.doesNotMatch(text, /VERYSECRET|my-account\/reset/);
  assert.match(preview.text, /only in the email to the member/);
  await sendQueuedEmails();
  assert.match(sender.sent[0]!.text, /https:\/\/choovie\.example\/my-account\/reset\?token=VERYSECRET/);
  assert.equal((await read(id)).status, "sent");
  assert.doesNotMatch(JSON.stringify(await read(id)), /VERYSECRET/);
  const [kept] = await db().select().from(passwordResetOutbox).where(eq(passwordResetOutbox.id, reset.id));
  assert.ok(kept!.sentAt);
});

test("an expired link or one of another member is not sent", async () => {
  process.env.EMAIL_DELIVERY = "live";
  const old = await resetMail(new Date(Date.parse(START) - 61 * 60_000));
  const stolen = await resetMail();
  const other = await person();
  await db().update(emailOutbox).set({ memberId: other.id }).where(eq(emailOutbox.id, stolen.id));
  await sendQueuedEmails();
  assert.equal(sender.sent.length, 0);
  assert.equal((await read(old.id)).status, "failed");
  assert.equal((await read(stolen.id)).status, "failed");
});
