// A card typed in at sign-up: one payment, one confirmation at the bank, and the card stays on the account.
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { eq } from "drizzle-orm";
import { db } from "../../src/db";
import { paymentMethods, stripeEvents } from "../../src/db/schema";
import { receiveStripeEvent } from "../../src/lib/account/stripe-events";
import { changePlan, startPlan } from "../../src/lib/account/subscription";
import { setClockForTests } from "../../src/lib/clock";
import { listCards } from "../../src/lib/payments/cards";
import { finishOpenPayments } from "../../src/lib/payments/open";
import { finishDatabase, migrateLoginDatabase } from "../auth/db";
import { useFakeCards, usePreviewGateway, type FakeCards } from "../support/fake-cards";
import { addMember, emptyShop, paymentsOf, plansOf } from "../support/shop";

let cards: FakeCards;
let ada: string;
const loud = console.error;

before(() => migrateLoginDatabase());
beforeEach(async () => {
  await emptyShop();
  await db().delete(stripeEvents);
  setClockForTests("2027-01-31T18:00:00Z");
  cards = useFakeCards();
  // Nobody here has a saved card, so only a typed one can pay.
  cards.mood = "no card";
  console.error = () => {};
  ada = await addMember("ada");
});
after(async () => {
  console.error = loud;
  usePreviewGateway();
  setClockForTests(null);
  await finishDatabase();
});

const start = (token: string | null, member = ada) => startPlan(member, "cinematic-gold", null, token);
const kept = async (member = ada) => (await db().select().from(paymentMethods).where(eq(paymentMethods.userId, member)).orderBy(paymentMethods.createdAt)).map((card) => [card.stripePaymentMethodId, card.isDefault]);
const intent = () => [...cards.intents.keys()][0]!;
const says = (id = "evt_1", reference = intent()) => receiveStripeEvent({ id, type: "payment_intent.succeeded", data: { object: { id: reference } } });

test("the bank is asked once: it pays the month and the card is kept as the one we charge", async () => {
  cards.mood = "confirm";
  const asked = await start("ctoken_1");
  assert.ok(!asked.ok && asked.reason === "confirm" && asked.clientSecret);
  assert.deepEqual([await plansOf(ada), await kept()], [[], []], "nothing before the bank's yes");
  cards.confirm(intent());
  assert.ok((await start(null)).ok);
  assert.deepEqual(await kept(), [["pm_ctoken_1", true]]);
  assert.deepEqual([(await listCards(ada))[0]!.last4, cards.taken, cards.intents.size], ["3155", [4999], 1]);
  assert.equal((await plansOf(ada)).length, 1);
});

test("the page closed at the bank: Stripe's message starts the plan and keeps the card, once", async () => {
  cards.mood = "confirm";
  await start("ctoken_1");
  cards.confirm(intent());
  await Promise.all([says("evt_1"), says("evt_2")]);
  assert.equal(await says("evt_1"), "repeated");
  assert.equal((await plansOf(ada)).length, 1);
  assert.deepEqual(await kept(), [["pm_ctoken_1", true]]);
  assert.ok((await start(null)).ok, "and the page that comes back sees a running plan");
  assert.deepEqual(cards.taken, [4999]);
});

test("without the page and without the message, the daily job starts the plan and keeps the card", async () => {
  cards.mood = "confirm";
  await start("ctoken_1");
  cards.confirm(intent());
  setClockForTests("2027-01-31T20:00:00Z");
  assert.equal((await finishOpenPayments()).applied, 1);
  assert.deepEqual(await kept(), [["pm_ctoken_1", true]]);
});

test("a card that could not be kept never undoes the plan, and Stripe's message brings it later", async () => {
  cards.mood = "ok";
  cards.keeping = "no answer";
  assert.ok((await start("ctoken_1")).ok);
  assert.deepEqual([(await plansOf(ada)).length, await kept()], [1, []]);
  await assert.rejects(says(), "so Stripe sends it again");
  cards.keeping = "ok";
  assert.equal(await says(), "done");
  assert.deepEqual(await kept(), [["pm_ctoken_1", true]]);
});

test("a declined card is not kept, and the next one pays", async () => {
  cards.mood = "declined";
  const refused = await start("ctoken_1");
  assert.ok(!refused.ok && refused.reason === "declined");
  assert.deepEqual([await plansOf(ada), await kept(), cards.taken], [[], [], []]);
  cards.mood = "ok";
  assert.ok((await start("ctoken_2")).ok);
  assert.deepEqual([await kept(), cards.taken], [[["pm_ctoken_2", true]], [4999]]);
});

test("a double click and a second tab, each with its own card token: one plan, one payment, one card", async () => {
  cards.mood = "ok";
  const answers = await Promise.all([1, 2, 3, 4].map((n) => start(`ctoken_${n}`)));
  assert.ok(answers.every((answer) => answer.ok), JSON.stringify(answers));
  assert.deepEqual([(await plansOf(ada)).length, cards.taken, (await kept()).length], [1, [4999], 1]);
  assert.equal((await paymentsOf(ada)).length, 1);
});

test("clicks a few milliseconds apart never make a second payment, not even one that is sent back", async () => {
  for (let round = 0; round < 25; round += 1) {
    await emptyShop();
    cards = useFakeCards();
    cards.mood = "ok";
    ada = await addMember("ada");
    const answers = await Promise.all([1, 2, 3, 4, 5, 6].map(async (n) => { await new Promise((go) => setTimeout(go, n * 4)); return start(`ctoken_${n}`); }));
    assert.ok(answers.every((answer) => answer.ok), JSON.stringify(answers));
    assert.deepEqual([cards.intents.size, cards.refunds], [1, 0]);
  }
});

test("paid, but the answer got lost: trying again with a new token takes nothing and keeps the card that paid", async () => {
  cards.mood = "pays, then silence";
  const lost = await start("ctoken_1");
  assert.ok(!lost.ok && lost.reason === "no_answer");
  cards.mood = "ok";
  assert.ok((await start("ctoken_2")).ok);
  assert.deepEqual([cards.taken, await kept()], [[4999], [["pm_ctoken_1", true]]]);
});

test("a made-up or used token pays nothing, and many cards on one account are stopped", async () => {
  cards.mood = "ok";
  for (const token of ["", "tok_visa", "ctoken_1 or 1=1", "pm_card_visa", { id: "ctoken_1" } as never]) assert.ok(!(await start(token)).ok);
  assert.equal(cards.intents.size, 0, "Stripe was not asked");
  cards.mood = "declined";
  for (let n = 0; n < 15; n += 1) await start(`ctoken_${n}`);
  cards.mood = "ok";
  const stopped = await start("ctoken_good");
  assert.ok(!stopped.ok && /Too many cards tried/.test(stopped.error));
  assert.deepEqual(cards.taken, []);
  setClockForTests("2027-01-31T19:30:00Z");
  assert.ok(!(await start("ctoken_3")).ok, "a used token");
  assert.ok((await start("ctoken_good")).ok);
});

test("changing the plan with another card makes that one the card we charge; a saved card adds nothing", async () => {
  cards.mood = "ok";
  await start("ctoken_1");
  setClockForTests("2027-02-02T18:00:00Z");
  assert.ok((await changePlan(ada, "masterpiece", "ctoken_2")).ok);
  assert.deepEqual(await kept(), [["pm_ctoken_1", false], ["pm_ctoken_2", true]]);
  setClockForTests("2027-02-03T18:00:00Z");
  assert.ok((await changePlan(ada, "infinite")).ok);
  assert.equal((await kept()).length, 2);
  assert.deepEqual(cards.taken, [4999, 6299, 12099]);
});

test("a late message about a payment doesn't bring a removed card back", async () => {
  cards.mood = "ok";
  await start("ctoken_1");
  await db().insert(stripeEvents).values({ id: "removed:pm_ctoken_1", type: "card.removed" });
  await db().delete(paymentMethods);
  await says();
  assert.deepEqual(await kept(), []);
});
