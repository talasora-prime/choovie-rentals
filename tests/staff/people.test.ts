// What staff read about members, emails and jobs: right, complete, and never a password, card or reset link.
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { after, before, beforeEach, test } from "node:test";
import { eq, sql } from "drizzle-orm";
import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { runDailyAction, sendAgainAction } from "../../src/app/staff/_actions/upkeep";
import { db } from "../../src/db";
import { boxes, emailOutbox, fees, jobRuns, passwordResetOutbox, payments, paymentMethods } from "../../src/db/schema";
import { setClockForTests } from "../../src/lib/clock";
import { queueEmail } from "../../src/lib/outbox";
import { setStaffSessionForTests } from "../../src/lib/staff/access";
import { dailyPreview } from "../../src/lib/staff/daily-preview";
import { setActionHeadersForTests } from "../../src/lib/staff/guard";
import { runSentence, runState } from "../../src/lib/staff/job-words";
import { memberNotes, pausedForReturns } from "../../src/lib/staff/members";
import { listMembers, readMember } from "../../src/lib/staff/people";
import { audits, boxFor, disc, emptyEverything, finish, migrateTestDatabase, person, subscribe } from "./fixtures";

registerHooks({ load: (url, context, next) => (url.endsWith(".css") ? { format: "module", source: "export default {}", shortCircuit: true } : next(url, context)) });

const is404 = (error: unknown) => (error as { digest?: string } | null)?.digest === "NEXT_HTTP_ERROR_FALLBACK;404";
const form = (values: Record<string, string>) => {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
};
type Page = (props: { params: Promise<Record<string, string>>; searchParams: Promise<Record<string, string>> }) => Promise<ReactElement>;
/** The page's HTML, as staff get it. */
async function html(path: string, params: Record<string, string> = {}, search: Record<string, string> = {}) {
  const page = ((await import(`../../src/app/staff/${path}/page.tsx`)) as { default: Page }).default;
  return renderToStaticMarkup(createElement("div", null, await page({ params: Promise.resolve(params), searchParams: Promise.resolve(search) })));
}

before(migrateTestDatabase);
beforeEach(async () => {
  await emptyEverything();
  setClockForTests("2027-02-01T16:00:00Z");
  setActionHeadersForTests(new Headers({ origin: "http://localhost", host: "localhost" }));
});
after(async () => {
  setStaffSessionForTests(undefined);
  setActionHeadersForTests(undefined);
  await finish();
});

test("a member with a late box is marked in the list, on the page and in the notes", async () => {
  const [late, fine] = [await person(), await person()];
  await subscribe(late.id);
  await subscribe(fine.id);
  const box = await boxFor(late.id, [[await disc("Alien")]]);
  const other = await boxFor(fine.id, [[await disc("Dune")]]);
  const out = { status: "delivered" as const, packedAt: new Date("2027-01-02T17:00:00Z"), shippedAt: new Date("2027-01-02T18:00:00Z"), deliveredAt: new Date("2027-01-04T18:00:00Z"), trackingNumber: "9400100000000000000001" };
  await db().update(boxes).set(out).where(eq(boxes.id, box.id));
  await db().update(boxes).set({ ...out, trackingNumber: "9400100000000000000002", returnScannedAt: new Date("2027-01-20T18:00:00Z") }).where(eq(boxes.id, other.id));
  const paused = await pausedForReturns();
  assert.deepEqual([...paused], [[late.id, [box.number]]]);
  assert.deepEqual((await listMembers("", "late", 1, [...paused.keys()])).rows.map((row) => row.id), [late.id]);
  assert.equal((await listMembers("", "late", 1, [])).total, 0);
  const [note] = memberNotes((await readMember(late.id))!);
  assert.deepEqual([note!.tone, note!.title, note!.href], ["bad", `Shipping paused: box ${box.number} is late`, `/staff/boxes/${box.number}`]);
  assert.deepEqual(memberNotes((await readMember(fine.id))!), []);
});

test("notes: failed fee, undecided fee, failed plan payment, ending plan; an old failure that was paid is no note", async () => {
  const member = await person();
  await subscribe(member.id, { cancelAtPeriodEnd: true });
  await db().insert(fees).values([
    { memberId: member.id, kind: "label", subject: "box:1", reason: "Label", amountCents: 700, status: "failed" },
    { memberId: member.id, kind: "damage", subject: "line:1", reason: "Scratched", amountCents: 900, status: "pending" },
  ]);
  const pay = (key: string, status: "failed" | "succeeded", day: string) => db().insert(payments).values({ memberId: member.id, purpose: "subscription", amountCents: 4999, status, gateway: "preview", idempotencyKey: key, description: "Plan", createdAt: new Date(day) });
  await pay("a", "failed", "2027-01-20T12:00:00Z");
  const titles = async () => memberNotes((await readMember(member.id))!).map((note) => note.title);
  assert.deepEqual(await titles(), ["A fee could not be charged", "The last plan payment failed", "A fee waits for your decision", "The plan is ending"]);
  await pay("b", "succeeded", "2027-01-21T12:00:00Z");
  assert.ok(!(await titles()).includes("The last plan payment failed"));
});

test("no page shows a password, a card reference or a reset link", async () => {
  const [staff, member] = [await person("staff"), await person()];
  await subscribe(member.id);
  await db().insert(paymentMethods).values({ userId: member.id, stripePaymentMethodId: "pm_secret_reference", brand: "visa", last4: "4242", expMonth: 12, expYear: 2030, isDefault: true });
  const [reset] = await db().insert(passwordResetOutbox).values({ userId: member.id, resetPath: "/reset-password?token=TOP-SECRET-TOKEN" }).returning();
  await queueEmail(db(), { kind: "password_reset", to: member.email, memberId: member.id, dedupeKey: "r", data: { outboxId: reset!.id } });
  const [mail] = await db().select().from(emailOutbox);
  setStaffSessionForTests(staff.id);
  const pages = [
    await html("members/[id]", { id: member.id }), await html("members"), await html("emails"), await html("log"),
    await html("emails/[id]", { id: mail!.id }), await html("emails/[id]", { id: mail!.id }, { view: "text" }),
  ];
  for (const page of pages) {
    assert.ok(page.length > 200);
    assert.doesNotMatch(page, /not-a-login-secret|pm_secret_reference|TOP-SECRET-TOKEN|reset-password\?|[?&]token=/);
    assert.ok(!page.includes(reset!.id), "not even the row that holds the link");
  }
  assert.match(pages[4]!, /The link is not shown/);
});

test("a contact question is shown as text in a frame without rights", async () => {
  setStaffSessionForTests((await person("staff")).id);
  await queueEmail(db(), { kind: "contact_copy", to: "staff@choovie.invalid", memberId: null, dedupeKey: "c", data: { name: "Eve", email: "eve@example.com", question: "\"><script>alert(1)</script><img src=x onerror=alert(2)>" } });
  const [mail] = await db().select().from(emailOutbox);
  const page = await html("emails/[id]", { id: mail!.id });
  assert.match(page, /<iframe[^>]* sandbox=""/);
  assert.doesNotMatch(page, /allow-scripts|allow-same-origin|<script|<img src=x/i);
  const inFrame = /srcDoc="([^"]*)"/i.exec(page)![1]!.replaceAll("&lt;", "<").replaceAll("&gt;", ">").replaceAll("&quot;", '"').replaceAll("&amp;", "&");
  assert.doesNotMatch(inFrame, /<script|<img src=x/i);
  assert.match(inFrame, /&lt;script&gt;/);
});

test("send again only touches a failed email and is logged", async () => {
  setStaffSessionForTests((await person("staff")).id);
  const member = await person();
  await queueEmail(db(), { kind: "welcome", to: member.email, memberId: member.id, dedupeKey: "w", data: { name: "Ada" } });
  const [mail] = await db().select().from(emailOutbox);
  assert.ok(!(await sendAgainAction(null, form({ emailId: mail!.id })))!.ok, "it is still in line");
  await db().update(emailOutbox).set({ status: "failed", attempts: 5 });
  assert.ok((await sendAgainAction(null, form({ emailId: mail!.id })))!.ok);
  assert.equal((await db().select().from(emailOutbox))[0]!.status, "queued");
  assert.equal((await audits("email.sent_again")).length, 1);
});

test("the daily job by hand: only an admin, the preview counts what is due, the run is kept", async () => {
  const [staff, admin, member] = [await person("staff"), await person("admin"), await person()];
  await subscribe(member.id, { currentPeriodStart: new Date("2027-01-01T12:00:00Z"), currentPeriodEnd: new Date("2027-01-31T12:00:00Z") });
  await queueEmail(db(), { kind: "welcome", to: member.email, memberId: member.id, dedupeKey: "w", data: { name: "Ada" } });
  const due = await dailyPreview();
  assert.deepEqual([due.plans, due.emails, due.fees], [1, 1, 0]);
  setStaffSessionForTests(staff.id);
  await assert.rejects(runDailyAction(), is404);
  assert.equal((await db().select().from(jobRuns)).length, 0);
  assert.match(await html("jobs"), /Only an admin/);
  setStaffSessionForTests(admin.id);
  // Without Stripe keys money goes to the built-in gateway, which moves none.
  const key = process.env.STRIPE_SECRET_KEY;
  delete process.env.STRIPE_SECRET_KEY;
  try {
    await runDailyAction();
  } finally {
    if (key !== undefined) process.env.STRIPE_SECRET_KEY = key;
  }
  const [run] = await db().select().from(jobRuns);
  assert.ok(run!.finishedAt);
  assert.match(runSentence(run!), /1 plan renewed/);
  assert.equal((await audits("job.started")).length, 1);
  assert.equal((await db().select({ n: sql<number>`count(*)::int` }).from(emailOutbox).where(eq(emailOutbox.status, "sent")))[0]!.n, 0, "nothing leaves the preview");
});

test("a run in words", () => {
  const at = new Date("2027-02-01T16:00:00Z");
  const run = (result: object, minutes = 1, finished = true) => ({ startedAt: new Date(at.getTime() - minutes * 60_000), finishedAt: finished ? at : null, result });
  assert.equal(runSentence(run({ plansRenewed: 2, errors: 0, emails: { held: 1 }, newThing: 3 })), "2 plans renewed, 1 email held here, 3 newThing");
  assert.equal(runSentence(run({})), "Nothing was due.");
  assert.deepEqual([runState(run({}), at).tone, runState(run({ errors: 1 }), at).tone, runState(run({ chargesFailed: 1 }), at).tone], ["good", "bad", "warn"]);
  assert.deepEqual([runState(run({}, 1, false), at).label, runState(run({}, 20, false), at).label], ["Running", "Stopped before the end"]);
});
