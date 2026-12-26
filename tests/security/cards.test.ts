// Security review: a card that was removed stays removed, whatever Stripe sends later.
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { eq } from "drizzle-orm";
import { POST as webhook } from "../../src/app/api/account/stripe/webhook/route";
import { db } from "../../src/db";
import { paymentMethods, stripeEvents, users } from "../../src/db/schema";
import { listCards, removeCard, saveCard } from "../../src/lib/payments/cards";
import { stripe } from "../../src/lib/stripe";
import { emptyEverything, finish, migrateTestDatabase, person } from "../staff/fixtures";
import { FAKE_KEY, stripeGone } from "../review/stripe-stand-in";

before(migrateTestDatabase);
beforeEach(async () => {
  await emptyEverything();
  await db().delete(stripeEvents);
  process.env.PAYMENTS_MODE = "stripe";
  process.env.STRIPE_SECRET_KEY = FAKE_KEY;
  process.env.STRIPE_WEBHOOK_SECRET = "whsec_review_only";
});
after(async () => {
  stripeGone();
  await finish();
});

/** Stripe, with one card of one customer. `detachWorks: false` is a removal that Stripe never heard of. */
function fakeStripe(detachWorks: boolean) {
  const card = { id: "pm_1", customer: "cus_ada" as string | null, card: { brand: "visa", last4: "4242", exp_month: 1, exp_year: 2031 } };
  const client = stripe();
  client.setupIntents.retrieve = (async () => ({ id: "seti_1", livemode: false, status: "succeeded", customer: "cus_ada", payment_method: { ...card } })) as never;
  client.paymentMethods.detach = (async () => {
    if (!detachWorks) throw new Error("connect ETIMEDOUT");
    card.customer = null;
    return card;
  }) as never;
  return card;
}

async function send(id: string, type: string, object: object): Promise<string> {
  const body = JSON.stringify({ id, object: "event", livemode: false, type, data: { object } });
  const signature = stripe().webhooks.generateTestHeaderString({ payload: body, secret: "whsec_review_only" });
  const response = await webhook(new Request("https://shop.example/api/account/stripe/webhook", { method: "POST", body, headers: { "stripe-signature": signature } }));
  assert.equal(response.status, 200);
  return ((await response.json()) as { result: string }).result;
}

async function ada() {
  const member = await person();
  await db().update(users).set({ stripeCustomerId: "cus_ada" }).where(eq(users.id, member.id));
  return member.id;
}

for (const detachWorks of [true, false]) {
  test(`a late "card is ready" message does not bring a removed card back (Stripe ${detachWorks ? "let go of it" : "still has it"})`, async () => {
    const id = await ada();
    fakeStripe(detachWorks);
    assert.ok((await saveCard(id, "seti_1")).ok);
    const [card] = await listCards(id);
    assert.ok((await removeCard(id, card!.id)).ok);
    assert.equal(await send("evt_late", "setup_intent.succeeded", { id: "seti_1", customer: "cus_ada" }), "ignored");
    assert.deepEqual(await listCards(id), []);
    assert.equal((await saveCard(id, "seti_1")).ok, false, "nor does the browser");
  });
}

test("a card that Stripe already let go of is never saved", async () => {
  const id = await ada();
  fakeStripe(true).customer = null;
  assert.equal(await send("evt_1", "setup_intent.succeeded", { id: "seti_1", customer: "cus_ada" }), "ignored");
  assert.equal((await db().select().from(paymentMethods)).length, 0);
});

test("the message alone still saves a new card once, for the member who owns the customer", async () => {
  const id = await ada();
  fakeStripe(true);
  assert.equal(await send("evt_1", "setup_intent.succeeded", { id: "seti_1", customer: "cus_ada" }), "done");
  assert.equal(await send("evt_1", "setup_intent.succeeded", { id: "seti_1", customer: "cus_ada" }), "repeated");
  assert.equal((await listCards(id)).length, 1);
  assert.equal(await send("evt_2", "setup_intent.succeeded", { id: "seti_1", customer: "cus_nobody" }), "ignored");
});
