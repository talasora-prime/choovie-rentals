// Wrong payment settings must stop payments. They must never give a plan away.
import assert from "node:assert/strict";
import { after, before, beforeEach, mock, test } from "node:test";
import { randomUUID } from "node:crypto";
import { db } from "../../src/db";
import { rentalOrders } from "../../src/db/schema";
import { POST as webhook } from "../../src/app/api/account/stripe/webhook/route";
import { GET as health } from "../../src/app/api/health/route";
import { changePlan, resumePlan, startPlan } from "../../src/lib/account/subscription";
import { addToCart } from "../../src/lib/cart/service";
import { placeOrder } from "../../src/lib/checkout/service";
import { setClockForTests } from "../../src/lib/clock";
import { chargeMember, gatewayName } from "../../src/lib/payments";
import { startCardSetup } from "../../src/lib/payments/cards";
import { paymentsState, UNAVAILABLE } from "../../src/lib/payments/mode";
import { logPayments } from "../../src/lib/payments/start-up";
import { runDaily } from "../../src/lib/rentals/jobs";
import { finishDatabase, migrateLoginDatabase } from "../auth/db";
import { useFakeCards, usePreviewGateway } from "../support/fake-cards";
import { addCode, addMember, ADDRESS, emptyShop, fullOrder, paymentsOf, plansOf } from "../support/shop";

const GOOD = `sk_test_${"a".repeat(24)}`; // not a real key
const LIVE = `sk_live_${"b".repeat(24)}`;
type Settings = { mode?: string; secret?: string; browser?: string; webhook?: string; production?: boolean };
const nodeEnv = process.env.NODE_ENV;

function set({ mode, secret, browser, webhook, production = false }: Settings) {
  const values = { PAYMENTS_MODE: mode, STRIPE_SECRET_KEY: secret, NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY: browser, STRIPE_WEBHOOK_SECRET: webhook, NODE_ENV: production ? "production" : nodeEnv };
  for (const [name, value] of Object.entries(values)) if (value === undefined) delete process.env[name]; else process.env[name] = value;
}

before(() => migrateLoginDatabase());
beforeEach(async () => { set({}); usePreviewGateway(); setClockForTests("2027-02-01T18:00:00Z"); await emptyShop(); });
after(async () => { set({}); setClockForTests(null); await finishDatabase(); });

test("the preview gateway needs its own setting; everything unclear is off", () => {
  const cases: [Settings, string][] = [
    [{}, "off"],
    [{ production: true }, "off"],
    [{ secret: GOOD }, "stripe"], // a .env from before this setting
    [{ secret: ` ${GOOD} `, production: true }, "stripe"],
    [{ mode: "", secret: GOOD }, "stripe"],
    [{ mode: "stripe", secret: "" }, "off"],
    [{ mode: "stripe", secret: "sk_test_" }, "off"],
    [{ mode: "stripe", secret: GOOD.slice(1) }, "off"],
    [{ mode: "stripe", secret: LIVE }, "off"],
    [{ mode: "stripe", secret: LIVE.replace("sk", "rk") }, "off"],
    [{ mode: "stripe", secret: "pk_test_abcdefghijklmnop" }, "off"],
    [{ mode: "preview" }, "preview"],
    [{ mode: "preview", secret: GOOD }, "preview"],
    [{ mode: "preview", production: true }, "preview"],
    [{ mode: "preview", secret: GOOD, production: true }, "off"],
    [{ mode: "preview", secret: "sk_tset_typo", production: true }, "off"],
    [{ mode: "preview", browser: "pk_test_abcdefghijklmnop", production: true }, "off"],
    [{ mode: "preview", webhook: "whsec_x", production: true }, "off"],
    [{ mode: "Preview" }, "off"],
    [{ mode: GOOD, secret: GOOD }, "off"], // the key in the wrong line
  ];
  for (const [settings, mode] of cases) {
    set(settings);
    const state = paymentsState();
    assert.equal(state.mode, mode, JSON.stringify(settings));
    assert.equal(state.problem === null, mode !== "off", "off always has a reason");
  }
});

test("the start-up log says what is wrong and never shows a key", () => {
  const lines: string[] = [];
  const keep = (line: string) => void lines.push(line);
  const spies = [mock.method(console, "log", keep), mock.method(console, "error", keep)];
  try {
    for (const settings of [{ secret: LIVE }, { secret: "sk_test_short" }, {}, { mode: GOOD }, { mode: "preview", secret: GOOD, webhook: "whsec_hidden", production: true }, { mode: "preview" }, { secret: GOOD }, { secret: GOOD, browser: "pk_test_abcdefghijklmnop" }]) {
      set(settings);
      logPayments();
    }
  } finally {
    for (const spy of spies) spy.mock.restore();
  }
  const words = [/OFF: .* live key/, /OFF: .* not a complete/, /OFF: .* missing/, /OFF: PAYMENTS_MODE must/, /OFF: .*STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET/, /preview/, /nobody can add a card/, /Stripe test mode\.$/];
  words.forEach((word, i) => assert.match(lines[i]!, word));
  assert.equal(lines.length, words.length);
  assert.doesNotMatch(lines.join(), /sk_live|sk_test|whsec_|pk_test/);
});

test("payments off: no plan starts, also not with a free month, and nothing is written down", async () => {
  await addCode("FREE", 100);
  const ada = await addMember();
  for (const secret of [LIVE, "sk_test_typo", undefined]) {
    set({ secret });
    for (const code of [null, "FREE"]) assert.deepEqual(await startPlan(ada, "cinematic-gold", code), { ok: false, error: UNAVAILABLE, reason: "no_answer" });
    const fee = await chargeMember({ memberId: ada, purpose: "fee", amountCents: 700, description: "Label", idempotencyKey: "fee:1" });
    assert.ok(!fee.ok && fee.paymentId === null);
    assert.deepEqual(await startCardSetup(ada), { ok: false, error: UNAVAILABLE });
  }
  assert.deepEqual([await plansOf(ada), await paymentsOf(ada)], [[], []]);
});

test("payments off: a member keeps the plan, places included orders, and buys nothing", async () => {
  const ada = await addMember();
  assert.ok((await startPlan(ada, "cinematic-gold", null)).ok);
  const [before] = await plansOf(ada);
  set({ secret: "sk_test_typo" });
  assert.equal((await changePlan(ada, "infinite")).ok, false);
  assert.deepEqual((await plansOf(ada))[0], before);

  const discs = await fullOrder();
  for (const id of discs) await addToCart(ada, id);
  const order = (service: string) => placeOrder({ id: ada, email: "ada@example.com" }, { key: randomUUID(), discIds: discs, service, shownCents: 499, shipping: ADDRESS, billing: null, notes: "", termsAccepted: true });
  const priority = await order("priority");
  assert.ok(!priority.ok && priority.error === UNAVAILABLE);
  assert.equal((await db().select().from(rentalOrders)).length, 0);
  assert.ok((await order("ground")).ok);
});

test("payments off for days: renewals wait without counting as refused, and go through once afterwards", async () => {
  const cards = useFakeCards();
  const ada = await addMember();
  assert.ok((await startPlan(ada, "cinematic-gold", null)).ok);
  process.env.STRIPE_SECRET_KEY = LIVE;
  assert.equal(gatewayName(), "off");
  for (const day of [1, 2, 3, 4, 5]) {
    setClockForTests(`2027-03-0${day}T19:00:00Z`);
    const run = await runDaily();
    assert.ok(run.ran);
    assert.deepEqual([run.result.unanswered, run.result.renewalsFailed, run.result.plansRenewed], [1, 0, 0]);
  }
  assert.equal((await plansOf(ada))[0]!.status, "active");
  assert.deepEqual(cards.taken, [4999]);
  process.env.STRIPE_SECRET_KEY = GOOD;
  const run = await runDaily();
  assert.ok(run.ran && run.result.plansRenewed === 1);
  assert.deepEqual(cards.taken, [4999, 4999]);
});

test("payments off: a month that is over during a pause can't be resumed for nothing", async () => {
  const { pausePlan } = await import("../../src/lib/account/subscription");
  const ada = await addMember();
  await startPlan(ada, "cinematic-gold", null);
  await pausePlan(ada);
  set({});
  setClockForTests("2027-03-20T18:00:00Z");
  assert.equal((await resumePlan(ada, 12099)).ok, false);
  assert.equal((await plansOf(ada))[0]!.status, "paused");
});

test("the health address shows the mode, not the reason, and stays 200 so a release is not thrown out", async () => {
  delete process.env.TYPESENSE_API_KEY;
  set({ secret: LIVE, webhook: "whsec_x" });
  const answer = await health();
  const body = await answer.json();
  assert.deepEqual([answer.status, body.status, body.payments], [200, "degraded", "off"]);
  assert.doesNotMatch(JSON.stringify(body), /live|STRIPE/);
  assert.equal((await webhook(new Request("http://localhost/api/account/stripe/webhook", { method: "POST", body: "{}" }))).status, 503);
  set({ secret: GOOD });
  assert.equal((await (await health()).json()).payments, "stripe");
});
