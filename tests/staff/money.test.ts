// Fees and renewals when the card company is slow, down, or its answer gets lost, and when something changes meanwhile.
import assert from "node:assert/strict";
import { after, afterEach, before, beforeEach, test } from "node:test";
import { eq } from "drizzle-orm";
import { db } from "../../src/db";
import { payments, plans, subscriptions } from "../../src/db/schema";
import { cancelPlan, changePlan, pausePlan } from "../../src/lib/account/subscription";
import { setClockForTests, shopDayAfter } from "../../src/lib/clock";
import { payFor, setCardGateway } from "../../src/lib/payments";
import { retryFee, waiveFee } from "../../src/lib/rentals/fees";
import { chargeMissingDiscs, checkInDisc, returnScanned } from "../../src/lib/rentals/fulfilment";
import { runDaily, type DailyCounts } from "../../src/lib/rentals/jobs";
import { FakeCards, type Mood } from "../support/fake-cards";
import { audits, copyStatus, deliveredBox, disc, emptyEverything, feesOf, finish, migrateTestDatabase, paymentsOf, person, planId, readBox, subscribe } from "./fixtures";

const DELIVERED = new Date("2027-02-11T05:00:00Z"); // February 10 in Milwaukee
let cards: FakeCards;
const loud = console.error;

before(migrateTestDatabase);
beforeEach(async () => {
  await emptyEverything();
  setClockForTests("2027-02-01T16:00:00Z");
  process.env.STRIPE_SECRET_KEY = "sk_test_notARealKeyJustLongEnough";
  setCardGateway((cards = new FakeCards()));
  console.error = () => {};
});
afterEach(() => {
  console.error = loud;
  setCardGateway(null);
  delete process.env.STRIPE_SECRET_KEY;
});
after(finish);

async function run(at?: string): Promise<DailyCounts> {
  if (at) setClockForTests(at);
  const result = await runDaily();
  assert.ok(result.ran);
  assert.equal(result.result.errors, 0);
  return result.result;
}
const runOnDay = (days: number, mood: Mood = "pay") => {
  cards.mood = mood;
  return run(`${shopDayAfter(DELIVERED, days)}T16:00:00Z`);
};

async function outBox() {
  const [staff, member] = [await person("staff"), await person()];
  const box = await deliveredBox(member.id, [[await disc("Alien", { cost: 2999 })], [await disc("Brazil", { cost: 1999 })]], DELIVERED);
  return { staff, member, box };
}
const statuses = async (memberId: string) => (await feesOf(memberId)).map((fee) => fee.status);

test("no answer on the charge day, the discs come back, and nothing is charged for them", async () => {
  const { staff, member, box } = await outBox();
  await runOnDay(60);
  assert.equal((await runOnDay(61, "down")).unanswered, 2);
  for (const line of box.lines) assert.ok((await checkInDisc(staff, { code: line.code, condition: "ok" })).ok);
  const next = await runOnDay(62);
  assert.deepEqual([next.charged, next.paymentsDropped, next.paymentsRefunded, next.unanswered], [0, 2, 0, 0]);
  assert.equal(cards.taken, 0);
  assert.deepEqual(cards.states(), ["cancelled", "cancelled"]);
  assert.deepEqual(await statuses(member.id), ["waived", "waived"]);
  assert.deepEqual((await paymentsOf(member.id)).map((row) => row.status), ["failed", "failed"]);
  for (const line of box.lines) assert.equal(await copyStatus(line.copyId), "available");
});

test("the money was taken but the answer got lost, then the discs come back: the money goes back too", async () => {
  const { staff, member, box } = await outBox();
  await runOnDay(60);
  await runOnDay(61, "lost");
  assert.equal(cards.taken, 4998);
  for (const line of box.lines) assert.ok((await checkInDisc(staff, { code: line.code, condition: "ok" })).ok);
  assert.equal((await runOnDay(62)).paymentsRefunded, 2);
  assert.equal(cards.taken, 0);
  assert.deepEqual((await paymentsOf(member.id)).map((row) => row.status), ["refunded", "refunded"]);
  assert.equal((await runOnDay(63)).paymentsRefunded, 0);
});

test("a lost answer with the discs still out is settled on the next run, paid once", async () => {
  const { member, box } = await outBox();
  await runOnDay(60);
  assert.equal((await runOnDay(61, "lost")).unanswered, 2);
  assert.equal((await runOnDay(62)).charged, 2);
  assert.equal(cards.taken, 4998);
  assert.deepEqual(await statuses(member.id), ["charged", "charged"]);
  const paid = await paymentsOf(member.id);
  assert.deepEqual((await feesOf(member.id)).map((fee) => fee.paymentId).sort(), paid.map((row) => row.id).sort());
  assert.equal((await readBox(box.id)).status, "closed");
  assert.equal(await copyStatus(box.lines[0]!.copyId), "sold");
});

test("the $7.00 label fee ends with a USPS scan, also after a try without an answer", async () => {
  const { staff, member, box } = await outBox();
  await runOnDay(28);
  assert.equal((await runOnDay(29, "down")).unanswered, 1);
  assert.ok((await returnScanned(staff, { boxId: box.id })).ok);
  const next = await runOnDay(30);
  assert.deepEqual([next.charged, next.paymentsDropped], [0, 1]);
  assert.equal(cards.taken, 0);
  assert.deepEqual(await statuses(member.id), ["waived"]);
});

test("a check-in in the middle of the charge waits for it: the disc is sold or the fee is waived, never both", async () => {
  const { staff, member, box } = await outBox();
  await runOnDay(60);
  let scan: ReturnType<typeof checkInDisc> | null = null;
  cards.beforePay = async () => {
    scan ??= checkInDisc(staff, { code: box.lines[0]!.code, condition: "ok" });
    await new Promise((resolve) => setTimeout(resolve, 60));
  };
  await runOnDay(61);
  const answer = await scan!;
  const line = (await feesOf(member.id)).find((fee) => fee.subject === `line:${box.lines[0]!.lineId}`)!;
  if (answer.ok) assert.deepEqual([line.status, await copyStatus(box.lines[0]!.copyId)], ["waived", "available"]);
  else assert.deepEqual([line.status, await copyStatus(box.lines[0]!.copyId)], ["charged", "sold"]);
  const charged = (await feesOf(member.id)).filter((fee) => fee.status === "charged").reduce((sum, fee) => sum + fee.amountCents, 0);
  assert.equal(cards.taken, charged);
});

test("staff waive a fee whose payment has no answer yet, and money that was taken goes back", async () => {
  const { staff, member } = await outBox();
  await runOnDay(28);
  await runOnDay(29, "lost");
  const [fee] = await feesOf(member.id);
  assert.ok((await waiveFee(staff, { feeId: fee!.id, reason: "Label got lost" })).ok);
  assert.equal((await runOnDay(30)).paymentsRefunded, 1);
  assert.equal(cards.taken, 0);
});

test("a fee opened again by staff is a new debt with its own notice", async () => {
  const { staff, member, box } = await outBox();
  await runOnDay(60);
  await runOnDay(61, "lost");
  assert.ok((await returnScanned(staff, { boxId: box.id })).ok);
  await runOnDay(62);
  assert.equal(cards.taken, 0);
  assert.ok((await chargeMissingDiscs(staff, box.id)).ok);
  assert.equal((await runOnDay(63)).charged, 0, "the notice goes out first");
  await runOnDay(64);
  assert.equal(cards.taken, 4998);
  assert.deepEqual((await paymentsOf(member.id)).map((row) => row.status).sort(), ["refunded", "refunded", "succeeded", "succeeded"]);
});

test("a bank that wants a confirmation: the try is closed, staff can try again", async () => {
  const { staff, member } = await outBox();
  await runOnDay(28);
  assert.equal((await runOnDay(29, "confirm")).chargesFailed, 1);
  assert.deepEqual(cards.states(), ["cancelled"]);
  const [fee] = await feesOf(member.id);
  assert.equal(fee!.status, "failed");
  cards.mood = "down";
  assert.match((await retryFee(staff, fee!.id)).message, /did not answer/);
  assert.equal((await runOnDay(30)).charged, 1, "the job finishes the retry");
  assert.equal(cards.taken, 700);
});

const END = new Date("2027-02-01T12:00:00Z");
async function duePlan() {
  const member = await person();
  await planId("masterpiece");
  const plan = await subscribe(member.id, { currentPeriodStart: new Date("2027-01-01T12:00:00Z"), currentPeriodEnd: END, createdAt: new Date("2027-01-01T12:00:00Z"), gateway: "stripe" });
  const read = async () => (await db().select({ sub: subscriptions, slug: plans.slug }).from(subscriptions).innerJoin(plans, eq(plans.id, subscriptions.planId)).where(eq(subscriptions.id, plan.id)))[0]!;
  return { member, plan, read };
}

test("a plan change at the same moment as the renewal: one month is paid, for the plan the member has", async () => {
  for (const slow of [0, 5, 20, 40]) {
    await emptyEverything();
    setCardGateway((cards = new FakeCards()));
    const { member, read } = await duePlan();
    const [change] = await Promise.all([changePlan(member.id, "masterpiece"), new Promise((resolve) => setTimeout(resolve, slow)).then(() => run())]);
    await run();
    const { sub, slug } = await read();
    const kept = (await paymentsOf(member.id)).filter((row) => row.status === "succeeded");
    assert.equal(cards.taken, kept.reduce((sum, row) => sum + row.amountCents, 0));
    // Either the change came first and is the only payment, or the old month was renewed first and then changed on purpose.
    if (change.ok) assert.equal(slug, "masterpiece");
    const renewals = (await audits("plan.renewed")).length;
    assert.equal(kept.length, (change.ok ? 1 : 0) + renewals, `after ${slow} ms`);
    assert.ok(sub.currentPeriodEnd! > END);
  }
});

test("the plan was changed between reading and charging: the old price is not taken", async () => {
  const { member, read } = await duePlan();
  // The renewal reads the plan, then waits for the member's lock, which the change holds.
  let renewal: Promise<DailyCounts> | null = null;
  cards.beforePay = async () => {
    cards.beforePay = null;
    renewal = run();
    await new Promise((resolve) => setTimeout(resolve, 150));
  };
  assert.ok((await changePlan(member.id, "masterpiece")).ok);
  const counts = await renewal!;
  assert.deepEqual([counts.plansRenewed, counts.renewalsFailed], [0, 0]);
  assert.equal((await read()).slug, "masterpiece");
  assert.equal(cards.states().filter((state) => state === "paid").length, 1);
});

test("a renewal without an answer: settled the next day, for the same month", async () => {
  const { member, read } = await duePlan();
  cards.mood = "lost";
  assert.equal((await run()).unanswered, 1);
  cards.mood = "pay";
  assert.equal((await run("2027-02-02T16:00:00Z")).plansRenewed, 1);
  assert.equal(cards.taken, 4999);
  assert.equal((await paymentsOf(member.id)).length, 1);
  assert.equal((await read()).sub.currentPeriodEnd!.toISOString(), "2027-03-01T12:00:00.000Z");
});

test("a renewal without an answer, then the member cancels, pauses or changes: the money goes back, or is never taken", async () => {
  const actions = { cancel: cancelPlan, pause: pausePlan, change: (id: string) => changePlan(id, "masterpiece") };
  for (const [name, act] of Object.entries(actions)) {
    for (const mood of ["lost", "down"] as const) {
      await emptyEverything();
      setClockForTests("2027-02-01T16:00:00Z");
      setCardGateway((cards = new FakeCards()));
      const { member } = await duePlan();
      cards.mood = mood;
      await run();
      cards.mood = "pay";
      assert.ok((await act(member.id)).ok, name);
      const next = await run("2027-02-02T16:00:00Z");
      assert.deepEqual([next.plansRenewed, next.paymentsRefunded, next.paymentsDropped], [0, mood === "lost" ? 1 : 0, mood === "lost" ? 0 : 1], `${name}, ${mood}`);
      const kept = (await paymentsOf(member.id)).filter((row) => row.status === "succeeded");
      assert.equal(kept.length, name === "change" ? 1 : 0);
      assert.equal(cards.taken, kept.reduce((sum, row) => sum + row.amountCents, 0));
      assert.deepEqual(await db().select().from(payments).where(eq(payments.status, "started")), []);
    }
  }
});

test("a bank that wants a confirmation counts as a failed day, four days", async () => {
  const { member } = await duePlan();
  cards.mood = "confirm";
  for (const day of [1, 1, 2, 3, 4, 5, 6]) await run(`2027-02-0${day}T16:00:00Z`);
  assert.deepEqual((await paymentsOf(member.id)).map((row) => row.status), Array(4).fill("failed"));
  assert.ok(cards.states().every((state) => state === "cancelled"));
});

test("a job that was off for three months takes one month, which starts now", async () => {
  const { member, read } = await duePlan();
  assert.equal((await run("2027-05-10T16:00:00Z")).plansRenewed, 1);
  await run("2027-05-11T16:00:00Z");
  assert.equal((await paymentsOf(member.id)).length, 1);
  const { sub } = await read();
  assert.deepEqual([sub.currentPeriodStart!.toISOString(), sub.currentPeriodEnd!.toISOString()], ["2027-05-10T16:00:00.000Z", "2027-06-10T16:00:00.000Z"]);
});

test("Priority Mail that was paid at the bank without an order goes back with the daily job", async () => {
  const member = await person();
  cards.mood = "lost";
  await payFor({ memberId: member.id, purpose: "shipping", amountCents: 800, description: "Priority Mail", idempotencyKey: `shipping:${member.id}:test` }, async () => null);
  assert.equal(cards.taken, 800);
  cards.mood = "pay";
  assert.equal((await run("2027-02-01T18:00:00Z")).paymentsRefunded, 1);
  assert.equal(cards.taken, 0);
});
