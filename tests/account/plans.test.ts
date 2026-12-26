import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { eq } from "drizzle-orm";
import Stripe from "stripe";
import { POST as webhook } from "../../src/app/api/account/stripe/webhook/route";
import { db } from "../../src/db";
import { discountCodes, rentalOrders, stripeEvents } from "../../src/db/schema";
import { cancelPlan, changePlan, keepPlan, nextMonth, pausePlan, payUnpaidMonth, resumePlan, startPlan } from "../../src/lib/account/subscription";
import { setClockForTests } from "../../src/lib/clock";
import { chargeMember } from "../../src/lib/payments";
import { finishOpenPayments } from "../../src/lib/payments/open";
import { readRentalState } from "../../src/lib/rentals/state";
import { finishDatabase, migrateLoginDatabase } from "../auth/db";
import { useFakeCards, usePreviewGateway } from "../support/fake-cards";
import { addCode, addMember, emptyShop, mailsOf, paymentsOf, plansOf } from "../support/shop";

before(() => migrateLoginDatabase());
beforeEach(async () => {
  usePreviewGateway();
  setClockForTests("2027-01-14T18:00:00Z");
  await emptyShop();
});
after(async () => {
  setClockForTests(null);
  await finishDatabase();
});

const amounts = async (memberId: string) => (await paymentsOf(memberId)).filter((row) => row.status === "succeeded").map((row) => row.amountCents);

test("a plan starts at once with a month, a payment and an email", async () => {
  const ada = await addMember();
  assert.ok((await startPlan(ada, "cinematic-gold", null)).ok);
  const [plan] = await plansOf(ada);
  assert.equal(plan!.status, "active");
  assert.equal(plan!.currentPeriodEnd!.toISOString(), "2027-02-14T18:00:00.000Z");
  assert.deepEqual(await amounts(ada), [4999]);
  assert.deepEqual(await mailsOf(ada), ["subscription_started"]);
  const state = await readRentalState(ada);
  assert.ok(state.next.ok && state.next.slot === 1);
});

test("20OFF takes 20 percent off the first month of each plan, once per member", async () => {
  const code = await addCode();
  for (const [slug, cents] of [["cinematic-gold", 3999], ["masterpiece", 5039], ["infinite", 9679]] as const) {
    const member = await addMember(slug);
    assert.ok((await startPlan(member, slug, " 20off ")).ok);
    assert.deepEqual(await amounts(member), [cents]);
  }
  const [row] = await db().select().from(discountCodes).where(eq(discountCodes.id, code));
  assert.equal(row!.uses, 3);

  const [again] = await plansOf(await addMember("again"));
  assert.equal(again, undefined);
  const eve = await addMember("eve");
  assert.ok((await startPlan(eve, "cinematic-gold", "20OFF")).ok);
  await cancelPlan(eve);
  setClockForTests("2027-03-01T18:00:00Z");
  const second = await startPlan(eve, "cinematic-gold", "20OFF");
  assert.ok(!second.ok);
  assert.match(second.error, /already used/);
  assert.ok((await startPlan(eve, "cinematic-gold", null)).ok);
  assert.deepEqual(await amounts(eve), [3999, 4999]);
});

test("wrong, switched off, old and used-up codes are refused", async () => {
  const ada = await addMember();
  await addCode("OFF", 20, { active: false });
  await addCode("OLD", 20, { endsAt: new Date("2027-01-01T00:00:00Z") });
  await addCode("GONE", 20, { maxUses: 1, uses: 1 });
  for (const code of ["NOPE", "OFF", "OLD", "GONE", "x".repeat(500)]) {
    const result = await startPlan(ada, "cinematic-gold", code);
    assert.ok(!result.ok && /isn't valid/.test(result.error), code);
  }
  const unknown = await startPlan(ada, "gold-for-free", null);
  assert.equal(unknown.ok, false);
  assert.deepEqual(await paymentsOf(ada), []);
});

test("the last use of a code goes to one of two members", async () => {
  await addCode("LAST", 20, { maxUses: 1 });
  const members = [await addMember("ada"), await addMember("bey")];
  const results = await Promise.all(members.map((id) => startPlan(id, "cinematic-gold", "LAST")));
  assert.equal(results.filter((result) => result.ok).length, 1);
});

test("a double click and two tabs start one plan and take one payment", async () => {
  for (const gateway of ["preview", "stripe"]) {
    const cards = gateway === "stripe" ? useFakeCards() : null;
    const ada = await addMember(gateway);
    await Promise.all([startPlan(ada, "masterpiece", null), startPlan(ada, "masterpiece", null)]);
    assert.equal((await plansOf(ada)).length, 1);
    assert.deepEqual(await amounts(ada), [6299]);
    assert.deepEqual(await mailsOf(ada), ["subscription_started"]);
    if (cards) assert.deepEqual(cards.taken, [6299]);
  }
});

test("two different plans at the same moment never cost twice", async () => {
  const cards = useFakeCards();
  const ada = await addMember();
  await Promise.all([startPlan(ada, "masterpiece", null), startPlan(ada, "infinite", null)]);
  setClockForTests("2027-01-14T21:00:00Z");
  await finishOpenPayments();
  assert.equal((await plansOf(ada)).length, 1);
  assert.equal(cards.taken.length, 1);
});

test("changing the plan costs the full new price, starts a new month and counts orders from now", async () => {
  const ada = await addMember();
  await startPlan(ada, "cinematic-gold", null);
  const address = {};
  for (const key of ["a", "b"]) await db().insert(rentalOrders).values({ memberId: ada, idempotencyKey: key, billing: address, delivery: address, createdAt: new Date("2027-01-15T00:00:00Z") });
  setClockForTests("2027-01-20T18:00:00Z");
  assert.equal((await readRentalState(ada)).ordersLeft, 0);
  assert.ok((await changePlan(ada, "infinite")).ok);
  assert.ok((await changePlan(ada, "infinite")).ok, "again changes nothing");
  const [plan] = await plansOf(ada);
  assert.equal(plan!.currentPeriodEnd!.toISOString(), "2027-02-20T18:00:00.000Z");
  assert.deepEqual(await amounts(ada), [4999, 12099]);
  assert.equal((await readRentalState(ada)).ordersLeft, 4);
  assert.deepEqual(await mailsOf(ada), ["subscription_started", "subscription_changed"]);
});

test("two tabs change one month to two plans: one change, one price", async () => {
  const cards = useFakeCards();
  const ada = await addMember();
  await startPlan(ada, "cinematic-gold", null);
  setClockForTests("2027-01-20T18:00:00Z");
  const results = await Promise.all([changePlan(ada, "masterpiece"), changePlan(ada, "infinite")]);
  assert.equal(results.filter((result) => result.ok).length, 1);
  setClockForTests("2027-01-20T21:00:00Z");
  await finishOpenPayments();
  assert.equal(cards.taken.length, 2, "the first month and one change");
  assert.equal((await readRentalState(ada)).subscription!.plan.priceCents, cards.taken[1]);
});

test("a declined change leaves the plan as it was", async () => {
  const cards = useFakeCards();
  const ada = await addMember();
  await startPlan(ada, "cinematic-gold", null);
  const [before] = await plansOf(ada);
  cards.mood = "declined";
  const result = await changePlan(ada, "infinite");
  assert.ok(!result.ok && result.reason === "declined");
  assert.deepEqual((await plansOf(ada))[0], before);
  assert.deepEqual(await mailsOf(ada), ["subscription_started"]);
});

test("a pause is free within the paid month, and a new month costs when it is over", async () => {
  const ada = await addMember();
  await startPlan(ada, "cinematic-gold", null);
  assert.ok((await pausePlan(ada)).ok);
  const paused = await readRentalState(ada);
  assert.ok(!paused.next.ok && paused.next.code === "plan_paused");
  assert.ok((await resumePlan(ada, 12099)).ok);
  assert.deepEqual(await amounts(ada), [4999]);
  await pausePlan(ada);
  setClockForTests("2027-03-03T12:00:00Z");
  await Promise.all([resumePlan(ada, 12099), resumePlan(ada, 12099)]);
  const [plan] = await plansOf(ada);
  assert.deepEqual([plan!.status, plan!.currentPeriodEnd!.toISOString()], ["active", "2027-04-03T12:00:00.000Z"]);
  assert.deepEqual(await amounts(ada), [4999, 4999]);
});

test("cancelling keeps the paid month, can be undone, and ends on its own", async () => {
  const ada = await addMember();
  assert.equal((await cancelPlan(ada)).ok, false);
  await startPlan(ada, "cinematic-gold", null);
  await cancelPlan(ada);
  await cancelPlan(ada);
  assert.deepEqual((await mailsOf(ada)).sort(), ["subscription_ending", "subscription_started"]);
  assert.ok((await readRentalState(ada)).next.ok);
  await keepPlan(ada);
  assert.equal((await plansOf(ada))[0]!.cancelAtPeriodEnd, false);
  await cancelPlan(ada);
  setClockForTests("2027-02-15T00:00:00Z");
  assert.equal((await keepPlan(ada)).ok, false, "too late");
  assert.ok((await startPlan(ada, "masterpiece", null)).ok);
  assert.deepEqual((await plansOf(ada)).map((plan) => plan.status), ["cancelled", "active"]);
});

test("a month ends on the last day when the next month is shorter", () => {
  assert.equal(nextMonth(new Date("2027-01-31T10:00:00Z")).toISOString(), "2027-02-28T10:00:00.000Z");
  assert.equal(nextMonth(new Date("2027-12-15T10:00:00Z")).toISOString(), "2028-01-15T10:00:00.000Z");
});

function signed(event: object, secret = "whsec_test_secret") {
  const payload = JSON.stringify(event);
  const signature = new Stripe("sk_test_notarealkey0000").webhooks.generateTestHeaderString({ payload, secret });
  return new Request("http://localhost/api/account/stripe/webhook", { method: "POST", body: payload, headers: { "stripe-signature": signature } });
}

test("the member pays at the bank and closes the page: the signed event starts the plan, once", async () => {
  const cards = useFakeCards();
  process.env.STRIPE_WEBHOOK_SECRET = "whsec_test_secret";
  const ada = await addMember();
  await addCode();
  cards.mood = "confirm";
  const asked = await startPlan(ada, "infinite", "20OFF");
  assert.ok(!asked.ok && asked.clientSecret);
  assert.equal((await plansOf(ada)).length, 0);
  const reference = (await paymentsOf(ada))[0]!.reference!;
  cards.confirm(reference);
  const event = { id: "evt_1", object: "event", type: "payment_intent.succeeded", livemode: false, data: { object: { id: reference } } };
  assert.equal((await webhook(signed(event, "whsec_other"))).status, 400);
  assert.equal((await webhook(signed({ ...event, livemode: true }))).status, 400);
  assert.equal((await plansOf(ada)).length, 0);
  const answers = [];
  for (let i = 0; i < 2; i += 1) answers.push((await (await webhook(signed(event))).json()).result);
  assert.deepEqual(answers, ["done", "repeated"]);
  assert.equal((await plansOf(ada)).length, 1);
  assert.ok((await startPlan(ada, "infinite", "20OFF")).ok, "the page that comes back late sees the plan");
  assert.deepEqual(cards.taken, [9679]);
  assert.equal((await db().select().from(stripeEvents)).length, 1);
});

test("choosing another plan ends the unfinished payment of the first", async () => {
  const cards = useFakeCards();
  const ada = await addMember();
  cards.mood = "confirm";
  await startPlan(ada, "infinite", null);
  cards.mood = "ok";
  assert.ok((await startPlan(ada, "cinematic-gold", null)).ok);
  assert.deepEqual(cards.taken, [4999]);
  assert.deepEqual((await paymentsOf(ada)).map((row) => row.status).sort(), ["failed", "succeeded"]);
  assert.ok([...cards.intents.values()].some((intent) => intent.cancelled));
});

test("a first plan that was paid after all is honored instead of the second", async () => {
  const cards = useFakeCards();
  const ada = await addMember();
  cards.mood = "pays, then silence";
  await startPlan(ada, "infinite", null);
  cards.mood = "ok";
  const second = await startPlan(ada, "cinematic-gold", null);
  assert.ok(!second.ok && /earlier payment/.test(second.error));
  assert.equal((await readRentalState(ada)).subscription!.plan.slug, "infinite");
  assert.deepEqual(cards.taken, [12099]);
});

test("Stripe stays silent about an older payment: nothing changes and the member can try again", async () => {
  const cards = useFakeCards();
  const ada = await addMember();
  cards.mood = "confirm";
  await startPlan(ada, "infinite", null);
  cards.mood = "silence";
  const result = await startPlan(ada, "cinematic-gold", null);
  assert.ok(!result.ok && result.reason === "no_answer");
  assert.deepEqual(cards.taken, []);
});

async function lostRenewal(cards: ReturnType<typeof useFakeCards>) {
  const ada = await addMember();
  await startPlan(ada, "cinematic-gold", null);
  const [plan] = await plansOf(ada);
  setClockForTests("2027-02-14T19:00:00Z");
  cards.mood = "pays, then silence";
  await chargeMember({ memberId: ada, purpose: "subscription", amountCents: 4999, description: "Cinematic Gold, monthly plan", idempotencyKey: `renewal:${plan!.id}:${plan!.currentPeriodEnd!.toISOString()}:2027-02-14` });
  cards.mood = "ok";
  return ada;
}

test("a renewal that was paid without an answer gives the month", async () => {
  const cards = useFakeCards();
  const ada = await lostRenewal(cards);
  setClockForTests("2027-02-14T21:00:00Z");
  assert.equal((await finishOpenPayments()).applied, 1);
  assert.equal((await plansOf(ada))[0]!.currentPeriodEnd!.toISOString(), "2027-03-14T18:00:00.000Z");
  assert.deepEqual(await payUnpaidMonth(ada), { ok: true, message: "Your plan is paid." });
  assert.deepEqual(cards.taken, [4999, 4999]);
});

test("a renewal that was paid without an answer goes back when the member cancelled", async () => {
  const cards = useFakeCards();
  const ada = await lostRenewal(cards);
  await cancelPlan(ada);
  setClockForTests("2027-02-14T21:00:00Z");
  assert.equal((await finishOpenPayments()).refunded, 1);
  assert.deepEqual(cards.taken, [4999]);
});

test("changing the plan while a renewal is open never costs both", async () => {
  const cards = useFakeCards();
  const ada = await lostRenewal(cards);
  const changed = await changePlan(ada, "infinite");
  assert.ok(!changed.ok && /earlier payment/.test(changed.error));
  assert.deepEqual(cards.taken, [4999, 4999]);
  assert.ok((await changePlan(ada, "infinite")).ok, "the second time it is on purpose");
});

test("a code for a free first month starts the plan without a payment", async () => {
  await addCode("FREE", 100);
  for (const gateway of ["preview", "stripe"]) {
    if (gateway === "stripe") useFakeCards();
    const ada = await addMember(gateway);
    const results = await Promise.all([startPlan(ada, "cinematic-gold", "FREE"), startPlan(ada, "cinematic-gold", "FREE")]);
    assert.ok(results.some((result) => result.ok));
    assert.equal((await plansOf(ada)).length, 1);
    assert.deepEqual(await paymentsOf(ada), []);
  }
});

test("the webhook is closed without test keys", async () => {
  assert.equal((await webhook(signed({ id: "evt_2" }))).status, 503);
});
