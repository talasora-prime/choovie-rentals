import assert from "node:assert/strict";
import { after, afterEach, before, beforeEach, test } from "node:test";
import { eq } from "drizzle-orm";
import { db } from "../../src/db";
import { emailOutbox, fees, jobRuns, payments, subscriptions } from "../../src/db/schema";
import { nextPeriodEnd } from "../../src/lib/account/period";
import { setClockForTests, shopDayAfter } from "../../src/lib/clock";
import { usePreviewGateway } from "../support/fake-cards";
import { setStripeCharger } from "../../src/lib/payments";
import { approveFee, chargeFee, retryFee, waiveFee } from "../../src/lib/rentals/fees";
import { chargeMissingDiscs, checkInDisc, returnScanned } from "../../src/lib/rentals/fulfilment";
import { runDaily, type DailyCounts } from "../../src/lib/rentals/jobs";
import { audits, copyStatus, deliveredBox, disc, emptyEverything, feesOf, finish, lineOf, mailsOf, migrateTestDatabase, paymentsOf, person, readBox, secondDatabase, subscribe, type TestDisc } from "./fixtures";

before(migrateTestDatabase);
beforeEach(async () => {
  usePreviewGateway();
  await emptyEverything();
  setClockForTests("2027-02-01T16:00:00Z");
});
afterEach(() => {
  usePreviewGateway();
});
after(finish);

const DELIVERED = new Date("2027-02-11T05:00:00Z"); // 11 p.m. on February 10 in Milwaukee

/** The job runs at 10 in the morning, `days` Milwaukee days after delivery. */
async function runOnDay(days: number, delivered = DELIVERED, utcHour = 16): Promise<DailyCounts> {
  setClockForTests(`${shopDayAfter(delivered, days)}T${utcHour}:00:00Z`);
  const run = await runDaily();
  assert.ok(run.ran);
  assert.equal(run.result.errors, 0);
  return run.result;
}

async function outBox(delivered = DELIVERED, shipped?: Date, discs?: TestDisc[][]) {
  const [staff, member] = [await person("staff"), await person()];
  const box = await deliveredBox(member.id, discs ?? [[await disc("Alien", { cost: 2999 })], [await disc("Brazil", { cost: 1999 })]], delivered, shipped);
  return { staff, member, box };
}
const kinds = async (memberId: string) => (await mailsOf(memberId)).map((mail) => mail.kind);

test("day by day: 15 nothing, 16 reminder, 21 quiet, 22 overdue, 27 quiet, 28 label fee, 29 to 59 quiet, 60 purchase, then the charge", async () => {
  const { member, box } = await outBox();
  await runOnDay(15);
  assert.deepEqual(await kinds(member.id), []);

  assert.equal((await runOnDay(16)).reminders, 1);
  const [reminder] = await mailsOf(member.id);
  assert.deepEqual([reminder!.kind, reminder!.data], ["return_reminder", { boxNumber: box.number, dueDay: "2027-03-03" }]);
  for (const day of [16, 17, 21]) assert.equal((await runOnDay(day)).reminders, 0, `day ${day}`);

  assert.equal((await runOnDay(22)).overdue, 1);
  await runOnDay(27);
  assert.deepEqual(await kinds(member.id), ["return_reminder", "return_overdue"]);
  assert.deepEqual(await feesOf(member.id), []);

  assert.equal((await runOnDay(28)).labelFees, 1);
  let [label] = await feesOf(member.id);
  assert.deepEqual([label!.kind, label!.status, label!.amountCents, label!.chargedAt], ["label", "notified", 700, null]);
  assert.deepEqual(await paymentsOf(member.id), [], "the email comes before the money");

  assert.equal((await runOnDay(29)).charged, 1);
  [label] = await feesOf(member.id);
  assert.equal(label!.status, "charged");
  assert.ok(label!.chargedAt! > label!.notifiedAt!);
  const paid = await paymentsOf(member.id);
  assert.deepEqual(paid.map((row) => [row.amountCents, row.status, row.purpose, row.id === label!.paymentId]), [[700, "succeeded", "fee", true]]);

  const quiet = await runOnDay(59);
  assert.deepEqual([quiet.purchases, quiet.charged, quiet.labelFees], [0, 0, 0]);

  assert.equal((await runOnDay(60)).purchases, 1);
  const notices = await mailsOf(member.id, "purchase_notice");
  assert.equal(notices.length, 1, "one email for both discs");
  assert.equal((notices[0]!.data as { amountCents: number }).amountCents, 4998);
  assert.equal((await readBox(box.id)).status, "delivered");
  assert.equal((await lineOf(box.lines[0]!.lineId)).condition, null);

  assert.equal((await runOnDay(61)).charged, 2);
  assert.deepEqual((await paymentsOf(member.id)).map((row) => row.amountCents).sort((a, b) => a - b), [700, 1999, 2999]);
  for (const line of box.lines) {
    assert.equal((await lineOf(line.lineId)).condition, "purchased");
    assert.equal(await copyStatus(line.copyId), "sold");
  }
  assert.equal((await readBox(box.id)).status, "closed");
  assert.deepEqual(await kinds(member.id), ["return_reminder", "return_overdue", "label_fee_notice", "purchase_notice"]);

  const done = await runOnDay(75);
  assert.deepEqual([done.charged, done.purchases, done.labelFees, done.reminders], [0, 0, 0, 0]);
});

test("the clock change in spring and autumn does not move a day", async () => {
  // March 14 and November 7, 2027 are the clock changes. One delivery just before midnight, one just after.
  for (const [delivered, hour] of [["2027-03-01T05:50:00Z", 15], ["2027-03-01T06:10:00Z", 15], ["2027-10-20T04:50:00Z", 16], ["2027-10-20T05:10:00Z", 16]] as const) {
    await emptyEverything();
    const at = new Date(delivered);
    const { member } = await outBox(at);
    await runOnDay(15, at, hour);
    assert.deepEqual(await kinds(member.id), [], delivered);
    await runOnDay(16, at, hour);
    assert.deepEqual(await kinds(member.id), ["return_reminder"], delivered);
    await runOnDay(21, at, hour);
    assert.deepEqual(await kinds(member.id), ["return_reminder"], delivered);
    await runOnDay(22, at, hour);
    assert.deepEqual(await kinds(member.id), ["return_reminder", "return_overdue"], delivered);
    await runOnDay(27, at, hour);
    assert.equal((await feesOf(member.id)).length, 0, delivered);
    await runOnDay(28, at, hour);
    assert.equal((await feesOf(member.id)).length, 1, delivered);
  }
});

test("a job late in the evening still counts Milwaukee days", async () => {
  const { member } = await outBox();
  // 05:30 UTC on March 10 is 11:30 p.m. on March 9 in Milwaukee: day 27.
  setClockForTests("2027-03-10T05:30:00Z");
  await runDaily();
  assert.equal((await feesOf(member.id)).length, 0);
  setClockForTests("2027-03-10T06:30:00Z");
  await runDaily();
  assert.equal((await feesOf(member.id)).length, 1);
});

test("boxes shipped in 2026 have no return date and never cost anything", async () => {
  // 11:59 p.m. on December 31 in Milwaukee is 2027 in UTC.
  const { member, box } = await outBox(new Date("2027-01-04T18:00:00Z"), new Date("2027-01-01T05:59:00Z"));
  for (const day of [16, 22, 28, 60, 61, 200]) await runOnDay(day, box.deliveredAt!);
  assert.deepEqual(await kinds(member.id), []);
  assert.deepEqual(await feesOf(member.id), []);
  const other = await outBox(new Date("2027-01-04T18:00:00Z"), new Date("2027-01-01T06:00:00Z"));
  await runOnDay(16, box.deliveredAt!);
  assert.deepEqual(await kinds(other.member.id), ["return_reminder"], "one minute later is the new policy");
});

test("two runs on one day, also at the same moment, do nothing twice", async () => {
  const second = secondDatabase();
  try {
    const { member } = await outBox();
    for (const day of [16, 22, 28, 29, 60, 61]) {
      setClockForTests(`${shopDayAfter(DELIVERED, day)}T16:00:00Z`);
      const runs = await Promise.all([runDaily(), runDaily({ id: null }, second.database)]);
      assert.ok(runs.some((run) => run.ran), `day ${day}`);
      await runDaily();
    }
    assert.deepEqual(await kinds(member.id), ["return_reminder", "return_overdue", "label_fee_notice", "purchase_notice"]);
    assert.deepEqual((await paymentsOf(member.id)).map((row) => row.amountCents).sort((a, b) => a - b), [700, 1999, 2999]);
    assert.equal((await audits("fee.charged")).length, 3);
  } finally {
    await second.close();
  }
});

test("a job that was down for weeks: the overdue email first, a day later the notice, a day later the charge", async () => {
  for (const [day, kind, count] of [[65, "purchase_notice", 2], [28, "label_fee_notice", 1]] as const) {
    await emptyEverything();
    const { member } = await outBox();
    for (const again of [day, day]) {
      const first = await runOnDay(again);
      assert.deepEqual([first.purchases, first.labelFees, first.charged], [0, 0, 0]);
    }
    assert.deepEqual(await kinds(member.id), ["return_overdue"]);
    assert.deepEqual(await feesOf(member.id), []);
    assert.equal((await runOnDay(day + 1)).charged, 0);
    assert.deepEqual(await kinds(member.id), ["return_overdue", kind]);
    assert.equal((await runOnDay(day + 2)).charged, count);
  }
});

test("a reminder that never left the site does not count as a first email", async () => {
  const { member } = await outBox();
  await runOnDay(16);
  await db().update(emailOutbox).set({ status: "failed" }).where(eq(emailOutbox.kind, "return_reminder"));
  assert.equal((await runOnDay(28)).overdue, 1);
  await db().update(emailOutbox).set({ status: "failed" }).where(eq(emailOutbox.kind, "return_overdue"));
  await runOnDay(29);
  assert.deepEqual(await feesOf(member.id), [], "staff see the failed emails first");
});

test("a USPS scan before the charge waives it, and the rules stop", async () => {
  const { staff, member, box } = await outBox();
  await runOnDay(16);
  await runOnDay(28);
  const scan = await returnScanned(staff, { boxId: box.id });
  assert.ok(scan.ok);
  assert.match(scan.message, /1 uncharged fee waived/);
  for (const day of [29, 35, 60, 61, 90]) await runOnDay(day);
  assert.equal((await feesOf(member.id))[0]!.status, "waived");
  assert.deepEqual(await paymentsOf(member.id), []);
  assert.deepEqual(await kinds(member.id), ["return_reminder", "label_fee_notice"]);
});

test("a disc that arrives between the notice and the charge is not charged", async () => {
  const { staff, member, box } = await outBox();
  await runOnDay(16);
  await runOnDay(60);
  assert.ok((await checkInDisc(staff, { code: box.lines[0]!.code, condition: "ok" })).ok);
  await runOnDay(61);
  assert.deepEqual((await feesOf(member.id)).map((fee) => fee.status), ["waived", "waived"], "the return is here, so the other disc is for staff to decide");
  assert.deepEqual(await paymentsOf(member.id), []);
  assert.equal((await lineOf(box.lines[1]!.lineId)).condition, null);
});

test("a return scanned but not here by day 60 is left to staff, who can then charge it with a notice first", async () => {
  const { staff, member, box } = await outBox();
  setClockForTests("2027-03-05T16:00:00Z");
  await returnScanned(staff, { boxId: box.id, day: "2027-03-02" });
  assert.ok(!(await chargeMissingDiscs(staff, box.id)).ok, "too early");
  await runOnDay(16);
  await runOnDay(61);
  assert.deepEqual(await feesOf(member.id), []);
  assert.ok((await chargeMissingDiscs(staff, box.id)).ok);
  const again = await chargeMissingDiscs(staff, box.id);
  assert.ok(again.ok && again.repeat);
  assert.equal((await mailsOf(member.id, "purchase_notice")).length, 1);
  assert.deepEqual(await paymentsOf(member.id), []);
  await runOnDay(62); // The notice turned "held" in this run, so it is charged on the next one.
  await runOnDay(63);
  assert.deepEqual((await feesOf(member.id)).map((fee) => fee.status), ["charged", "charged"]);
  assert.equal((await readBox(box.id)).status, "closed");
});

test("fees waived by a scan can be opened again by staff when nothing arrives", async () => {
  const { staff, member, box } = await outBox();
  await runOnDay(16);
  await runOnDay(60);
  await returnScanned(staff, { boxId: box.id });
  assert.deepEqual((await feesOf(member.id)).map((fee) => fee.status), ["waived", "waived"]);
  setClockForTests("2027-05-10T16:00:00Z");
  assert.ok((await chargeMissingDiscs(staff, box.id)).ok);
  assert.equal((await mailsOf(member.id, "purchase_notice")).length, 2);
  setClockForTests("2027-05-11T16:00:00Z");
  await runDaily();
  setClockForTests("2027-05-12T16:00:00Z");
  await runDaily();
  assert.deepEqual((await feesOf(member.id)).map((fee) => fee.status), ["charged", "charged"]);
});

test("discs that were charged are the member's: a late return is not checked in silently", async () => {
  const { staff, box } = await outBox();
  await runOnDay(16);
  await runOnDay(60);
  await runOnDay(61);
  const late = await checkInDisc(staff, { code: box.lines[0]!.code, condition: "ok" });
  assert.ok(!late.ok);
  assert.match(late.message, /belongs to the member/);
  assert.equal(await copyStatus(box.lines[0]!.copyId), "sold");
});

test("a charge needs its email: not sent on the live site means no charge", async () => {
  const { staff, member } = await outBox();
  await runOnDay(16);
  await runOnDay(28);
  const [fee] = await feesOf(member.id);
  await db().update(emailOutbox).set({ status: "failed" }).where(eq(emailOutbox.kind, "label_fee_notice"));
  setClockForTests("2027-03-20T16:00:00Z");
  assert.equal(await chargeFee(staff, fee!.id), "waiting");
  process.env.EMAIL_DELIVERY = "live";
  try {
    await db().update(emailOutbox).set({ status: "held" }).where(eq(emailOutbox.kind, "label_fee_notice"));
    assert.equal(await chargeFee(staff, fee!.id), "waiting", "held is not sent");
    await db().update(emailOutbox).set({ status: "sent", sentAt: new Date("2027-03-20T10:00:00Z") }).where(eq(emailOutbox.kind, "label_fee_notice"));
    assert.equal(await chargeFee(staff, fee!.id), "waiting", "sent six hours ago");
    setClockForTests("2027-03-21T10:00:00Z");
    assert.equal(await chargeFee(staff, fee!.id), "charged");
  } finally {
    delete process.env.EMAIL_DELIVERY;
  }
});

function stripeSays(...answers: boolean[]) {
  process.env.PAYMENTS_MODE = "stripe";
  process.env.STRIPE_SECRET_KEY = "sk_test_notARealKeyJustLongEnough";
  const keys: string[] = [];
  setStripeCharger(async (charge) => {
    keys.push(charge.idempotencyKey);
    return answers.shift() ? { ok: true, reference: "pi_test" } : { ok: false, reference: null, error: "Your card was declined." };
  });
  return keys;
}

test("a failed charge stays for staff: the job does not repeat it, a retry is the same debt", async () => {
  const { staff, member } = await outBox();
  await runOnDay(16);
  await runOnDay(28);
  const keys = stripeSays(false, false, true);
  assert.equal((await runOnDay(29)).chargesFailed, 1);
  assert.equal((await runOnDay(30)).chargesFailed, 0);
  assert.equal(keys.length, 1);
  const [fee] = await feesOf(member.id);
  assert.equal(fee!.status, "failed");
  assert.ok(!(await retryFee(staff, fee!.id)).ok);
  assert.ok((await retryFee(staff, fee!.id)).ok);
  assert.equal(new Set(keys).size, 1);
  assert.equal((await paymentsOf(member.id)).length, 1);
  assert.equal((await feesOf(member.id))[0]!.status, "charged");
  assert.ok(!(await retryFee(staff, fee!.id)).ok);
  assert.equal(keys.length, 3);
});

test("two retries at the same moment charge once", async () => {
  const second = secondDatabase();
  try {
    const { staff, member } = await outBox();
  await runOnDay(16);
    await runOnDay(28);
    stripeSays(false);
    await runOnDay(29);
    usePreviewGateway();
    const [fee] = await feesOf(member.id);
    await Promise.all([retryFee(staff, fee!.id), retryFee(staff, fee!.id, second.database)]);
    assert.equal((await paymentsOf(member.id)).filter((row) => row.status === "succeeded").length, 1);
    assert.equal((await audits("fee.charged")).length, 1);
  } finally {
    await second.close();
  }
});

test("staff waive with a reason, once, and never after the charge", async () => {
  const { staff, member } = await outBox();
  await runOnDay(16);
  await runOnDay(28);
  const [fee] = await feesOf(member.id);
  assert.ok(!(await waiveFee(staff, { feeId: fee!.id, reason: " " })).ok);
  assert.ok((await waiveFee(staff, { feeId: fee!.id, reason: "Label was lost in the mail" })).ok);
  assert.ok((await waiveFee(staff, { feeId: fee!.id, reason: "again" })).ok);
  await runOnDay(29);
  assert.deepEqual(await paymentsOf(member.id), []);
  assert.equal((await audits("fee.waived"))[0]!.actorId, staff.id);
  assert.ok(!(await waiveFee(staff, { feeId: "nope", reason: "x" })).ok);
});

test("a damage fee: staff approve an amount up to the replacement cost, then email, then charge", async () => {
  const { staff, member, box } = await outBox();
  setClockForTests("2027-02-20T16:00:00Z");
  await checkInDisc(staff, { code: box.lines[1]!.code, condition: "damaged" });
  await checkInDisc(staff, { code: box.lines[0]!.code, condition: "ok" });
  setClockForTests("2027-02-25T16:00:00Z");
  await runDaily();
  const [fee] = await feesOf(member.id);
  assert.equal(fee!.status, "pending", "the job never charges it by itself");
  for (const amountCents of [0, -5, 2000, 10.5]) assert.ok(!(await approveFee(staff, { feeId: fee!.id, amountCents })).ok, String(amountCents));
  assert.ok((await approveFee(staff, { feeId: fee!.id, amountCents: 1000 })).ok);
  const again = await approveFee(staff, { feeId: fee!.id, amountCents: 1500 });
  assert.ok(again.ok && again.repeat);
  await runDaily();
  assert.deepEqual(await paymentsOf(member.id), []);
  setClockForTests("2027-02-26T16:00:00Z");
  await runDaily();
  assert.deepEqual((await paymentsOf(member.id)).map((row) => row.amountCents), [1000]);
  assert.equal((await mailsOf(member.id, "damage_notice")).length, 1);
});

test("plans on Stripe cards and on the preview gateway both renew here", async () => {
  const [card, preview] = [await person(), await person()];
  for (const [member, gateway] of [[card, "stripe"], [preview, "preview"]] as const) await subscribe(member.id, { currentPeriodEnd: new Date("2027-02-01T12:00:00Z"), gateway });
  const run = await runDaily();
  assert.ok(run.ran);
  assert.equal(run.result.plansRenewed, 2);
});

test("preview plans renew on the sign-up day and count orders from there, once", async () => {
  const second = secondDatabase();
  try {
    const member = await person();
    const end = new Date("2027-02-15T09:30:00Z");
    const plan = await subscribe(member.id, { currentPeriodStart: new Date("2027-01-15T09:30:00Z"), currentPeriodEnd: end, ordersCountedFrom: new Date("2027-01-15T09:30:00Z"), createdAt: new Date("2027-01-15T09:30:00Z") });
    setClockForTests("2027-02-15T09:00:00Z");
    await runDaily();
    assert.deepEqual(await paymentsOf(member.id), []);
    setClockForTests("2027-02-15T16:00:00Z");
    await Promise.all([runDaily(), runDaily({ id: null }, second.database)]);
    await runDaily();
    const [row] = await db().select().from(subscriptions).where(eq(subscriptions.id, plan.id));
    assert.deepEqual([row!.currentPeriodStart, row!.currentPeriodEnd, row!.ordersCountedFrom], [end, new Date("2027-03-15T09:30:00Z"), end]);
    assert.deepEqual((await paymentsOf(member.id)).map((payment) => [payment.amountCents, payment.purpose, payment.gateway]), [[4999, "subscription", "preview"]]);
  } finally {
    await second.close();
  }
});

test("sign-up on the 31st: the last day of a short month, then the 31st again", () => {
  const signedUp = new Date("2027-01-31T12:00:00Z");
  const feb = nextPeriodEnd(signedUp, signedUp);
  assert.equal(feb.toISOString(), "2027-02-28T12:00:00.000Z");
  assert.equal(nextPeriodEnd(feb, signedUp).toISOString(), "2027-03-31T12:00:00.000Z");
  assert.equal(nextPeriodEnd(new Date("2027-12-31T12:00:00Z"), signedUp).toISOString(), "2028-01-31T12:00:00.000Z");
  // A plan change on the 14th starts a new rhythm.
  assert.equal(nextPeriodEnd(new Date("2027-03-14T12:00:00Z"), signedUp).toISOString(), "2027-04-14T12:00:00.000Z");
});

test("a cancelled plan ends with its month, paused plans and old Stripe Subscriptions are left alone", async () => {
  const past = new Date("2027-01-20T12:00:00Z");
  const [ending, paused, pausedEnding, stripe] = [await person(), await person(), await person(), await person()];
  await subscribe(ending.id, { currentPeriodEnd: new Date("2027-02-10T12:00:00Z"), cancelAtPeriodEnd: true });
  await subscribe(paused.id, { currentPeriodEnd: past, status: "paused" });
  await subscribe(pausedEnding.id, { currentPeriodEnd: past, status: "paused", cancelAtPeriodEnd: true });
  await subscribe(stripe.id, { currentPeriodEnd: past, gateway: "stripe", stripeSubscriptionId: "sub_old" });
  const states = async () => Object.fromEntries((await db().select().from(subscriptions)).map((row) => [row.userId, [row.status, row.currentPeriodEnd!.toISOString()]]));
  await runDaily();
  assert.deepEqual(await states(), {
    [ending.id]: ["active", "2027-02-10T12:00:00.000Z"], [paused.id]: ["paused", past.toISOString()], [pausedEnding.id]: ["cancelled", past.toISOString()], [stripe.id]: ["active", past.toISOString()],
  });
  setClockForTests("2027-02-10T16:00:00Z");
  await runDaily();
  assert.equal((await states())[ending.id]![0], "cancelled");
  assert.deepEqual(await db().select().from(payments), []);
});

test("a renewal that fails is tried once a day, four days, and keeps the old month", async () => {
  const member = await person();
  await subscribe(member.id, { currentPeriodEnd: new Date("2027-02-01T12:00:00Z") });
  const keys = stripeSays();
  for (const day of ["01", "01", "02", "03", "04", "05", "06"]) {
    setClockForTests(`2027-02-${day}T16:00:00Z`);
    await runDaily();
  }
  assert.equal(keys.length, 4);
  const [row] = await db().select().from(subscriptions);
  assert.equal(row!.currentPeriodEnd!.toISOString(), "2027-02-01T12:00:00.000Z");
  assert.equal(row!.status, "active");
});

test("one broken row does not stop the others, and the run says so", async () => {
  const broken = await outBox();
  await db().execute(`create function no_mail() returns trigger language plpgsql as $$ begin if new.member_id = '${broken.member.id}' then raise exception 'broken row'; end if; return new; end $$`);
  await db().execute(`create trigger no_mail before insert on email_outbox for each row execute function no_mail()`);
  const silent = console.error;
  console.error = () => {};
  try {
    const fine = await outBox();
    setClockForTests(`${shopDayAfter(DELIVERED, 16)}T16:00:00Z`);
    const run = await runDaily();
    assert.ok(run.ran);
    assert.deepEqual([run.result.errors, run.result.reminders], [1, 1]);
    assert.deepEqual(await kinds(fine.member.id), ["return_reminder"]);
    const [saved] = await db().select().from(jobRuns);
    assert.equal((saved!.result as DailyCounts).errors, 1);
  } finally {
    console.error = silent;
    await db().execute("drop trigger no_mail on email_outbox");
    await db().execute("drop function no_mail()");
  }
});
