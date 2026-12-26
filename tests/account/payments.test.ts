import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { eq } from "drizzle-orm";
import { db } from "../../src/db";
import { payments, users } from "../../src/db/schema";
import { chargeMember, payFor, setStripeCharger, type Charge } from "../../src/lib/payments";
import { finishOpenPayments, finishPayment } from "../../src/lib/payments/open";
import { finishDatabase, migrateLoginDatabase } from "../auth/db";
import { useFakeCards, usePreviewGateway } from "../support/fake-cards";
import { addMember, emptyShop, paymentsOf } from "../support/shop";

before(() => migrateLoginDatabase());
beforeEach(async () => {
  usePreviewGateway();
  await emptyShop();
});
after(finishDatabase);

const fee = (memberId: string, more: Partial<Charge> = {}): Charge => ({ memberId, purpose: "fee", amountCents: 700, description: "New return label for box 1042", idempotencyKey: "fee:1", ...more });
const rename = (memberId: string, name: string) => async (tx: Parameters<Parameters<typeof payFor>[1]>[0]) => {
  await tx.update(users).set({ name }).where(eq(users.id, memberId));
  return name;
};
const nameOf = async (id: string) => (await db().select({ name: users.name }).from(users).where(eq(users.id, id)))[0]!.name;

test("the preview gateway records a payment once, also for two requests at the same moment", async () => {
  const ada = await addMember();
  const results = await Promise.all([chargeMember(fee(ada)), chargeMember(fee(ada))]);
  assert.deepEqual(results.map((result) => result.ok && result.replayed).sort(), [false, true]);
  const rows = await paymentsOf(ada);
  assert.equal(rows.length, 1);
  assert.deepEqual([rows[0]!.gateway, rows[0]!.status, rows[0]!.amountCents], ["preview", "succeeded", 700]);
});

test("the payment is saved as started before the card is asked", async () => {
  const cards = useFakeCards();
  const ada = await addMember();
  let seen = "";
  cards.beforePay = async () => {
    seen = (await paymentsOf(ada))[0]!.status;
  };
  assert.ok((await chargeMember(fee(ada))).ok);
  assert.equal(seen, "started");
  assert.equal((await paymentsOf(ada))[0]!.status, "succeeded");
});

test("two requests at the same moment with one key take the money once", async () => {
  const cards = useFakeCards();
  const ada = await addMember();
  const results = await Promise.all([1, 2, 3].map(() => chargeMember(fee(ada))));
  assert.ok(results.every((result) => result.ok));
  assert.deepEqual(cards.taken, [700]);
  assert.equal((await paymentsOf(ada)).length, 1);
});

test("a declined card changes nothing, and the same debt can be paid with the next card", async () => {
  const cards = useFakeCards();
  const ada = await addMember();
  cards.mood = "declined";
  const refused = await payFor(fee(ada), rename(ada, "Paid"));
  assert.ok(!refused.ok && refused.reason === "declined");
  assert.match(refused.error, /declined/);
  assert.equal(await nameOf(ada), null);
  assert.equal((await paymentsOf(ada))[0]!.status, "failed");
  cards.mood = "ok";
  const paid = await payFor(fee(ada), rename(ada, "Paid"));
  assert.ok(paid.ok && paid.value === "Paid");
  assert.equal(await nameOf(ada), "Paid");
  assert.deepEqual(cards.taken, [700]);
  assert.equal((await paymentsOf(ada)).length, 1);
});

test("when Stripe takes the money but the answer gets lost, the next try finds it and does not charge again", async () => {
  const cards = useFakeCards();
  const ada = await addMember();
  cards.mood = "pays, then silence";
  const lost = await payFor(fee(ada), rename(ada, "Paid"));
  assert.ok(!lost.ok && lost.reason === "no_answer" && lost.paymentId === null);
  assert.equal(await nameOf(ada), null);
  assert.equal((await paymentsOf(ada))[0]!.status, "started");
  cards.mood = "ok";
  const found = await payFor(fee(ada), rename(ada, "Paid"));
  assert.ok(found.ok && !found.replayed);
  assert.equal(await nameOf(ada), "Paid");
  assert.deepEqual(cards.taken, [700]);
});

test("a change that is refused never reaches the card", async () => {
  const cards = useFakeCards();
  const ada = await addMember();
  await assert.rejects(() => payFor(fee(ada), async () => Promise.reject(new Error("The last copy is gone"))), /last copy/);
  assert.deepEqual(cards.taken, []);
});

test("no card on the account is an answer, not a crash", async () => {
  const cards = useFakeCards();
  const ada = await addMember();
  cards.mood = "no card";
  const refused = await chargeMember(fee(ada));
  assert.ok(!refused.ok && refused.reason === "no_card" && refused.paymentId);
  cards.mood = "ok";
  assert.ok((await chargeMember(fee(ada))).ok);
});

test("a bank that wants a confirmation gets it, then the same request goes through", async () => {
  const cards = useFakeCards();
  const ada = await addMember();
  cards.mood = "confirm";
  const asked = await payFor(fee(ada), rename(ada, "Paid"), { present: true });
  assert.ok(!asked.ok && asked.reason === "confirm" && asked.clientSecret);
  assert.equal(await nameOf(ada), null);
  cards.confirm("pi_fee:1");
  const paid = await payFor(fee(ada), rename(ada, "Paid"), { present: true });
  assert.ok(paid.ok);
  assert.deepEqual(cards.taken, [700]);
});

test("one key can't be used for another amount or another member", async () => {
  useFakeCards();
  const ada = await addMember("ada");
  const bey = await addMember("bey");
  assert.ok((await chargeMember(fee(ada))).ok);
  await assert.rejects(() => chargeMember(fee(ada, { amountCents: 1 })), /another payment/);
  await assert.rejects(() => chargeMember(fee(bey)), /another payment/);
  const nothing = await chargeMember(fee(ada, { amountCents: 0, idempotencyKey: "fee:2" }));
  assert.ok(!nothing.ok && nothing.reason === "not_valid");
});

test("a Priority Mail payment without an order goes back, a fee stays with its own job", async () => {
  const cards = useFakeCards();
  const ada = await addMember();
  cards.mood = "pays, then silence";
  await chargeMember(fee(ada));
  await chargeMember(fee(ada, { purpose: "shipping", amountCents: 499, idempotencyKey: "shipping:a:1" }));
  cards.mood = "declined";
  await chargeMember(fee(ada, { purpose: "shipping", amountCents: 499, idempotencyKey: "shipping:a:2" }));
  cards.mood = "ok";
  assert.deepEqual(await finishOpenPayments(), { applied: 0, refunded: 0, dropped: 0, waiting: 0 }, "nothing is an hour old yet");
  assert.deepEqual(await finishOpenPayments(new Date(Date.now() + 2 * 3_600_000)), { applied: 0, refunded: 1, dropped: 0, waiting: 0 });
  assert.deepEqual(cards.taken, [700]);
  const rows = await db().select().from(payments).where(eq(payments.purpose, "shipping"));
  assert.deepEqual(rows.map((row) => row.status).sort(), ["failed", "refunded"]);
  assert.deepEqual(await finishOpenPayments(new Date(Date.now() + 2 * 3_600_000)), { applied: 0, refunded: 0, dropped: 0, waiting: 0 });
});

const priority = (memberId: string) => fee(memberId, { purpose: "shipping", amountCents: 499, idempotencyKey: "shipping:a:1" });
const later = () => new Date(Date.now() + 2 * 3_600_000);

test("two that finish the same payment at once refund it once, and nothing stays open", async () => {
  const cards = useFakeCards();
  const ada = await addMember();
  cards.mood = "pays, then silence";
  await chargeMember(priority(ada));
  cards.mood = "ok";
  const [row] = await paymentsOf(ada);
  assert.deepEqual((await Promise.all([finishPayment(row!), finishPayment(row!), finishPayment(row!)])).sort(), ["dropped", "dropped", "refunded"]);
  assert.equal(cards.refunds, 1);
  assert.deepEqual((await paymentsOf(ada)).map((one) => one.status), ["refunded"]);
});

test("refunded money never pays for the next try: a new payment is made", async () => {
  const cards = useFakeCards();
  const ada = await addMember();
  for (const round of [1, 2]) {
    cards.mood = "pays, then silence";
    await chargeMember(priority(ada));
    cards.mood = "ok";
    assert.equal((await finishOpenPayments(later())).refunded, 1, `round ${round}`);
    assert.deepEqual(cards.taken, []);
  }
  assert.ok((await chargeMember(priority(ada))).ok);
  assert.deepEqual(cards.taken, [499]);
  assert.deepEqual((await paymentsOf(ada)).map((one) => one.status).sort(), ["refunded", "refunded", "succeeded"]);
});

test("a refund whose answer was lost is noted, not made twice", async () => {
  const cards = useFakeCards();
  const ada = await addMember();
  cards.mood = "pays, then silence";
  await chargeMember(priority(ada));
  cards.mood = "ok";
  const [row] = await paymentsOf(ada);
  await cards.refund(row!.reference!);
  assert.equal(await finishPayment(row!), "refunded");
  assert.equal(cards.refunds, 1);
});

test("the job comes by while an old payment is being tried again: the member gets what they pay for", async () => {
  const cards = useFakeCards();
  const ada = await addMember();
  cards.mood = "silence";
  await payFor(priority(ada), rename(ada, "Placed"));
  cards.mood = "ok";
  let job: Promise<unknown> | null = null;
  cards.beforePay = async () => {
    job ??= finishOpenPayments(later());
    await new Promise((resolve) => setTimeout(resolve, 150));
  };
  assert.ok((await payFor(priority(ada), rename(ada, "Placed"))).ok);
  await job;
  assert.deepEqual([cards.taken, cards.refunds, await nameOf(ada)], [[499], 0, "Placed"]);
});

test("the job closes a payment just before the member's turn: a new one is opened and paid once", async () => {
  const cards = useFakeCards();
  const ada = await addMember();
  cards.mood = "declined";
  await chargeMember(priority(ada));
  cards.mood = "ok";
  const [row] = await paymentsOf(ada);
  // The payment is open again, the member's request has read it, and the job is faster.
  cards.afterRead = async () => {
    cards.afterRead = null;
    await finishPayment(row!);
  };
  assert.ok((await chargeMember(priority(ada))).ok);
  assert.deepEqual(cards.taken, [499]);
  assert.deepEqual((await paymentsOf(ada)).map((one) => one.status), ["succeeded"]);
});

test("a card company that can't be reached is not a declined card: nothing stays behind", async () => {
  const cards = useFakeCards();
  const ada = await addMember();
  cards.mood = "unreachable";
  const result = await chargeMember(priority(ada));
  assert.ok(!result.ok && result.reason === "no_answer");
  assert.equal((await finishOpenPayments(later())).dropped, 1);
  assert.deepEqual(await paymentsOf(ada), []);
});

test("the simple stand-in for other lanes answers yes and no", async () => {
  usePreviewGateway();
  process.env.PAYMENTS_MODE = "stripe";
  process.env.STRIPE_SECRET_KEY = "sk_test_notarealkey0000";
  const ada = await addMember();
  setStripeCharger(async () => ({ ok: false, reference: null, error: "No" }));
  const no = await chargeMember(fee(ada));
  assert.ok(!no.ok && no.error === "No" && no.paymentId);
  setStripeCharger(async () => ({ ok: true, reference: "pi_1" }));
  assert.ok((await chargeMember(fee(ada))).ok);
});

test("live keys count as no keys", async () => {
  const { stripe, stripeBrowserKey, stripeTestConfigured } = await import("../../src/lib/stripe");
  process.env.PAYMENTS_MODE = "stripe";
  for (const key of ["sk_live_abcdefghijklmnop", "rk_live_abcdefghijklmnop", "sk_test_", "pk_test_abcdefghijklmnop", ""]) {
    process.env.STRIPE_SECRET_KEY = key;
    assert.equal(stripeTestConfigured(), false, key);
    assert.throws(() => stripe(), /test key/);
  }
  process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY = "pk_live_abcdefghijklmnop";
  assert.equal(stripeBrowserKey(), null);
});
