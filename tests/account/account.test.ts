import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { eq } from "drizzle-orm";
import Stripe from "stripe";
import { db } from "../../src/db";
import { plans as planTable, boxes, stripeEvents, subscriptions, users } from "../../src/db/schema";
import { POST as addressPost } from "../../src/app/api/account/addresses/route";
import { GET as accountGet } from "../../src/app/api/account/route";
import { POST as paymentPost } from "../../src/app/api/account/payment-methods/route";
import { POST as setupPost } from "../../src/app/api/account/payment-methods/setup/route";
import { POST as webhookPost } from "../../src/app/api/account/stripe/webhook/route";
import { POST as subscriptionPost } from "../../src/app/api/account/subscription/route";
import { parseAddress, saveAddress } from "../../src/lib/account/addresses";
import { beginCardSetup, setupIntentCreateParams } from "../../src/lib/account/card-setup";
import { listMemberOrders } from "../../src/lib/account/orders";
import { confirmSavedCard, listPaymentMethods, rejectUntrustedCard, savePaymentMethod, type VerifiedCard } from "../../src/lib/account/payment-methods";
import { readMemberPlanStatus } from "../../src/lib/account/plan-status";
import { receiveAccountWebhook } from "../../src/lib/account/stripe-events";
import type { MemberBilling } from "../../src/lib/account/subscription";
import { applyStripeSubscriptionEvent, changeMemberPlan, pauseMemberPlan } from "../../src/lib/account/subscription";
import { planBySlug, plans } from "../../src/lib/plans";
import { registerMember } from "../../src/lib/auth/users";
import { emptyAccountTables, finishDatabase, migrateLoginDatabase } from "../auth/db";

let savedStripeKey: string | undefined;

before(async () => {
  savedStripeKey = process.env.STRIPE_SECRET_KEY;
  delete process.env.STRIPE_SECRET_KEY;
  await migrateLoginDatabase();
});

beforeEach(async () => {
  await emptyAccountTables();
  delete process.env.STRIPE_SECRET_KEY;
  delete process.env.STRIPE_WEBHOOK_SECRET;
  delete process.env.STRIPE_PRICE_CINEMATIC_GOLD;
  delete process.env.STRIPE_PRICE_MASTERPIECE;
  delete process.env.STRIPE_PRICE_INFINITE;
});

after(async () => {
  if (savedStripeKey === undefined) delete process.env.STRIPE_SECRET_KEY;
  else process.env.STRIPE_SECRET_KEY = savedStripeKey;
  await finishDatabase();
});

async function planId(slug: "cinematic-gold" | "masterpiece" | "infinite") {
  const plan = planBySlug(slug);
  assert.ok(plan);
  const [existing] = await db().select({ id: planTable.id }).from(planTable).where(eq(planTable.slug, slug)).limit(1);
  if (existing) return existing.id;
  const [created] = await db()
    .insert(planTable)
    .values({
      slug: plan.slug,
      name: plan.name,
      priceCents: plan.priceCents,
      discsPerMonth: plan.discsPerMonth,
      atATime: plan.atATime,
      ordersPerMonth: plan.ordersPerMonth,
      popular: plan.popular ?? false,
    })
    .returning({ id: planTable.id });
  return created.id;
}

async function member(username: string) {
  const created = await registerMember({
    email: `${username}@example.com`,
    username,
    password: "password-1",
    plan: "cinematic-gold",
  });
  assert.equal(created.ok, true);
  if (!created.ok) throw new Error("register failed");
  return created.memberId;
}

function billing(calls: string[]): MemberBilling {
  return {
    configured: true,
    async changePrice(input) {
      calls.push(`change:${input.priceId}`);
      return { currentPeriodEnd: new Date("2026-12-01T00:00:00.000Z") };
    },
    async pause(id) {
      calls.push(`pause:${id}`);
      return { currentPeriodEnd: new Date("2026-12-01T00:00:00.000Z") };
    },
    async cancel(id) {
      calls.push(`cancel:${id}`);
      return { currentPeriodEnd: new Date("2026-12-01T00:00:00.000Z") };
    },
  };
}

test("one member cannot read or change another member's account data", async () => {
  const ada = await member("ada");
  const bey = await member("bey");
  await saveAddress(ada, {
    kind: "billing",
    fullName: "Ada Lovelace",
    line1: "1 Analytical Way",
    line2: "",
    city: "London",
    region: "LDN",
    postalCode: "W1",
    country: "UK",
    phone: "",
  });
  await savePaymentMethod(ada, { stripePaymentMethodId: "pm_ada", brand: "visa", last4: "4242", expMonth: 12, expYear: 2030 });
  await db().insert(boxes).values({ memberId: ada, planSlug: "cinematic-gold", discsPerOrder: 6 });
  await db().insert(subscriptions).values({ userId: ada, planId: await planId("cinematic-gold"), status: "active", stripeSubscriptionId: "sub_ada" });

  const beyOrders = await listMemberOrders(bey);
  const beyMethods = await listPaymentMethods(bey);
  const beyStatus = await readMemberPlanStatus(bey);
  assert.equal(beyOrders.length, 0);
  assert.equal(beyMethods.length, 0);
  assert.equal(beyStatus.subscription, null);
  assert.equal(beyStatus.memberId, bey);

  const parsed = parseAddress({ userId: ada, kind: "billing", fullName: "Ada", line1: "1", city: "London", region: "LDN", postalCode: "W1" });
  assert.equal(parsed.ok, false);
  const rejected = await addressPost(
    new Request("http://127.0.0.1:3001/api/account/addresses", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ userId: ada, kind: "shipping", fullName: "Bey", line1: "2 Street", city: "Paris", region: "IDF", postalCode: "75001" }),
    }),
  );
  assert.equal(rejected.status, 401);
  const adaStatus = await readMemberPlanStatus(ada);
  assert.equal(adaStatus.subscription?.plan.slug, "cinematic-gold");
  assert.equal(adaStatus.subscription?.plan.priceCents, plans[0].priceCents);
  assert.equal(adaStatus.selectedPlan?.slug, "cinematic-gold");
});

test("plan changes reject browser prices and unknown slugs, and do not call Stripe when it is not configured", async () => {
  const ada = await member("ada");
  const bey = await member("bey");
  await db().insert(subscriptions).values({ userId: ada, planId: await planId("cinematic-gold"), status: "active", stripeSubscriptionId: "sub_ada" });
  await db().insert(subscriptions).values({ userId: bey, planId: await planId("infinite"), status: "active", stripeSubscriptionId: "sub_bey" });
  const calls: string[] = [];
  const fake = billing(calls);

  const priced = await changeMemberPlan(ada, { plan: "masterpiece", priceCents: 1 }, fake);
  assert.equal(priced.ok, false);
  if (!priced.ok) assert.match(priced.error, /price/i);
  const unknown = await changeMemberPlan(ada, { plan: "free-forever" }, fake);
  assert.equal(unknown.ok, false);
  assert.equal(calls.length, 0);

  const unconfigured = await changeMemberPlan(ada, { plan: "masterpiece" }, { ...fake, configured: false });
  assert.equal(unconfigured.ok, false);
  if (!unconfigured.ok) assert.match(unconfigured.error, /did not run/);
  assert.equal((await readMemberPlanStatus(ada)).subscription?.plan.slug, "cinematic-gold");

  process.env.STRIPE_PRICE_MASTERPIECE = "price_masterpiece_contract";
  const changed = await changeMemberPlan(ada, { plan: "masterpiece" }, fake);
  assert.equal(changed.ok, true);
  assert.deepEqual(calls, ["change:price_masterpiece_contract"]);
  assert.equal((await readMemberPlanStatus(ada)).subscription?.plan.priceCents, planBySlug("masterpiece")?.priceCents);
  assert.equal((await readMemberPlanStatus(bey)).subscription?.plan.slug, "infinite");

  const paused = await pauseMemberPlan(bey, { action: "pause", price: 100 }, fake);
  assert.equal(paused.ok, false);
  assert.equal(calls.length, 1);
  assert.equal((await readMemberPlanStatus(bey)).subscription?.status, "active");
});

test("account and subscription routes require the signed-in member", async () => {
  const account = await accountGet();
  assert.equal(account.status, 401);
  const subscription = await subscriptionPost(
    new Request("http://127.0.0.1:3001/api/account/subscription", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "change", plan: "masterpiece", priceCents: 1 }),
    }),
  );
  assert.equal(subscription.status, 401);
  const [row] = await db().select().from(subscriptions);
  assert.equal(row, undefined);
});

test("a stripe subscription event updates only the matching member", async () => {
  const ada = await member("ada");
  const bey = await member("bey");
  await db().insert(subscriptions).values({ userId: ada, planId: await planId("cinematic-gold"), status: "active", stripeSubscriptionId: "sub_ada" });
  await db().insert(subscriptions).values({ userId: bey, planId: await planId("infinite"), status: "active", stripeSubscriptionId: "sub_bey" });
  const result = await applyStripeSubscriptionEvent({
    type: "customer.subscription.updated",
    data: { object: { id: "sub_ada", status: "active", pause_collection: { behavior: "void" } } },
  });
  assert.equal(result.updated, true);
  assert.equal((await readMemberPlanStatus(ada)).subscription?.status, "paused");
  assert.equal((await readMemberPlanStatus(bey)).subscription?.status, "active");
  const ignored = await applyStripeSubscriptionEvent({
    type: "customer.subscription.deleted",
    data: { object: { id: "sub_missing", status: "canceled" } },
  });
  assert.equal(ignored.updated, false);
});

function verifiedCard(overrides: Partial<VerifiedCard> = {}): VerifiedCard {
  return {
    status: "succeeded",
    customerId: "cus_ada",
    paymentMethodId: "pm_ada_card",
    brand: "visa",
    last4: "4242",
    expMonth: 12,
    expYear: 2030,
    ...overrides,
  };
}

test("the browser cannot supply a card number or a card summary", async () => {
  assert.match(rejectUntrustedCard({ number: "4242424242424242" }) ?? "", /not accepted/i);
  assert.match(rejectUntrustedCard({ setupIntentId: "seti_browser", brand: "visa", last4: "4242" }) ?? "", /not the browser/i);
  assert.match(rejectUntrustedCard({ setupIntentId: "pi_charge" }) ?? "", /did not finish/i);
  assert.equal(rejectUntrustedCard({ setupIntentId: "seti_browser" }), null);

  const unpaid = await paymentPost(
    new Request("http://127.0.0.1:3001/api/account/payment-methods", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ number: "4242424242424242", setupIntentId: "seti_browser" }),
    }),
  );
  assert.equal(unpaid.status, 401);
  const setup = await setupPost(new Request("http://127.0.0.1:3001/api/account/payment-methods/setup", { method: "POST" }));
  assert.equal(setup.status, 401);
  const [row] = await db().select().from(users);
  assert.equal(row, undefined);
});

test("a saved card comes from the verified setup and a retry returns the same row", async () => {
  const ada = await member("ada");
  const bey = await member("bey");
  await db().update(users).set({ stripeCustomerId: "cus_ada" }).where(eq(users.id, ada));
  const loader = async () => verifiedCard();

  const declined = await confirmSavedCard(ada, "seti_declined", async () => verifiedCard({ status: "requires_payment_method", paymentMethodId: "pm_declined", last4: "0002" }));
  assert.equal(declined.ok, false);
  if (!declined.ok) assert.equal(declined.status, 409);

  const actionRequired = await confirmSavedCard(ada, "seti_action", async () => verifiedCard({ status: "requires_action", paymentMethodId: "pm_action", last4: "3220" }));
  assert.equal(actionRequired.ok, false);
  if (!actionRequired.ok) assert.equal(actionRequired.status, 409);

  const wrongCustomer = await confirmSavedCard(ada, "seti_other", async () => verifiedCard({ customerId: "cus_other", paymentMethodId: "pm_other" }));
  assert.equal(wrongCustomer.ok, false);
  if (!wrongCustomer.ok) assert.equal(wrongCustomer.status, 403);

  const saved = await confirmSavedCard(ada, "seti_ok", loader);
  assert.equal(saved.ok, true);
  if (!saved.ok) return;
  assert.equal(saved.record.brand, "visa");
  assert.equal(saved.record.last4, "4242");
  assert.equal(saved.record.isDefault, true);

  const again = await confirmSavedCard(ada, "seti_ok", loader);
  assert.equal(again.ok, true);
  if (!again.ok) return;
  assert.equal(again.record.id, saved.record.id);

  const second = await confirmSavedCard(ada, "seti_two", async () => verifiedCard({ paymentMethodId: "pm_second", brand: "mastercard", last4: "4444" }));
  assert.equal(second.ok, true);
  if (!second.ok) return;
  assert.equal(second.record.isDefault, false);
  assert.equal(second.record.id === saved.record.id, false);

  assert.equal((await listPaymentMethods(bey)).length, 0);
  assert.equal((await listPaymentMethods(ada)).length, 2);
  const [subscription] = await db().select().from(subscriptions);
  assert.equal(subscription, undefined);
});

test("card setup has no amount and does not create a subscription", async () => {
  const params = setupIntentCreateParams({ customerId: "cus_ada", memberId: "member-1" });
  assert.equal(params.usage, "off_session");
  assert.deepEqual(params.automatic_payment_methods, { enabled: true, allow_redirects: "never" });
  assert.equal("payment_method_types" in params, false);
  assert.equal("amount" in params, false);
  assert.equal("subscription" in params, false);

  const ada = await member("ada");
  let calls = 0;
  const unconfigured = await beginCardSetup(ada, "idem-key-12345678", async () => {
    calls += 1;
    return { clientSecret: "seti_secret" };
  });
  assert.equal(unconfigured.ok, false);
  if (!unconfigured.ok) assert.equal(unconfigured.status, 503);
  assert.equal(calls, 0);

  process.env.STRIPE_SECRET_KEY = "sk_test_0123456789abcdef";
  try {
    const missingKey = await beginCardSetup(ada, "short", async () => {
      calls += 1;
      return { clientSecret: "seti_secret" };
    });
    assert.equal(missingKey.ok, false);
    if (!missingKey.ok) assert.equal(missingKey.status, 400);
    assert.equal(calls, 0);

    await db().update(users).set({ stripeCustomerId: "cus_ada" }).where(eq(users.id, ada));
    const started = await beginCardSetup(ada, "idem-key-12345678", async (input) => {
      calls += 1;
      assert.equal(input.customerId, "cus_ada");
      assert.equal(input.memberId, ada);
      assert.equal(input.idempotencyKey, "idem-key-12345678");
      return { clientSecret: "seti_secret_value" };
    });
    assert.equal(started.ok, true);
    if (started.ok) assert.equal(started.clientSecret, "seti_secret_value");
    assert.equal(calls, 1);
    const [subscription] = await db().select().from(subscriptions);
    assert.equal(subscription, undefined);
  } finally {
    delete process.env.STRIPE_SECRET_KEY;
  }
});

test("subscription and invoice webhooks apply once and do not treat past_due as cancelled", async () => {
  const ada = await member("ada");
  await db().insert(subscriptions).values({ userId: ada, planId: await planId("cinematic-gold"), status: "active", stripeSubscriptionId: "sub_ada" });

  const pastDue = await receiveAccountWebhook({
    id: "evt_due_1",
    type: "customer.subscription.updated",
    data: { object: { id: "sub_ada", status: "past_due" } },
  });
  assert.deepEqual(pastDue, { updated: true, duplicate: false });
  assert.equal((await readMemberPlanStatus(ada)).subscription?.status, "active");

  const paused = await receiveAccountWebhook({
    id: "evt_pause_1",
    type: "customer.subscription.updated",
    data: { object: { id: "sub_ada", status: "active", pause_collection: { behavior: "void" } } },
  });
  assert.deepEqual(paused, { updated: true, duplicate: false });
  assert.equal((await readMemberPlanStatus(ada)).subscription?.status, "paused");
  const replay = await receiveAccountWebhook({
    id: "evt_pause_1",
    type: "customer.subscription.updated",
    data: { object: { id: "sub_ada", status: "canceled" } },
  });
  assert.deepEqual(replay, { updated: false, duplicate: true });
  assert.equal((await readMemberPlanStatus(ada)).subscription?.status, "paused");

  const failed = await receiveAccountWebhook({
    id: "evt_fail_1",
    type: "invoice.payment_failed",
    data: { object: { subscription: "sub_ada" } },
  });
  assert.deepEqual(failed, { updated: false, duplicate: false });
  assert.equal((await readMemberPlanStatus(ada)).subscription?.status, "paused");
  const failedAgain = await receiveAccountWebhook({
    id: "evt_fail_1",
    type: "invoice.payment_failed",
    data: { object: { subscription: "sub_ada" } },
  });
  assert.deepEqual(failedAgain, { updated: false, duplicate: true });

  const payment = await receiveAccountWebhook({
    id: "evt_pi_1",
    type: "payment_intent.succeeded",
    data: { object: { id: "pi_test" } },
  });
  assert.deepEqual(payment, { updated: false, duplicate: false });
  const stored = await db().select({ id: stripeEvents.id }).from(stripeEvents);
  assert.deepEqual(stored.map((row) => row.id).sort(), ["evt_due_1", "evt_fail_1", "evt_pause_1"]);
});

test("a signed webhook rejects a bad signature and ignores payment settlement", async () => {
  process.env.STRIPE_SECRET_KEY = "sk_test_0123456789abcdef";
  delete process.env.STRIPE_WEBHOOK_SECRET;
  const ada = await member("ada");
  await db().insert(subscriptions).values({ userId: ada, planId: await planId("cinematic-gold"), status: "active", stripeSubscriptionId: "sub_signed" });
  const payload = JSON.stringify({
    id: "evt_signed_1",
    object: "event",
    type: "customer.subscription.updated",
    data: { object: { id: "sub_signed", object: "subscription", status: "past_due" } },
  });
  try {
    const missingSecret = await webhookPost(
      new Request("http://127.0.0.1:3001/api/account/stripe/webhook", {
        method: "POST",
        headers: { "stripe-signature": "t=1,v1=bad", "content-type": "application/json" },
        body: payload,
      }),
    );
    assert.equal(missingSecret.status, 503);

    const secret = "whsec_test_secret_value_not_real";
    process.env.STRIPE_WEBHOOK_SECRET = secret;
    const signature = new Stripe("sk_test_0123456789abcdef").webhooks.generateTestHeaderString({ payload, secret });
    const accepted = await webhookPost(
      new Request("http://127.0.0.1:3001/api/account/stripe/webhook", {
        method: "POST",
        headers: { "stripe-signature": signature, "content-type": "application/json" },
        body: payload,
      }),
    );
    assert.equal(accepted.status, 200);
    assert.deepEqual(await accepted.json(), { updated: true, duplicate: false });
    assert.equal((await readMemberPlanStatus(ada)).subscription?.status, "active");

    const replay = await webhookPost(
      new Request("http://127.0.0.1:3001/api/account/stripe/webhook", {
        method: "POST",
        headers: { "stripe-signature": signature, "content-type": "application/json" },
        body: payload,
      }),
    );
    assert.equal(replay.status, 200);
    assert.deepEqual(await replay.json(), { updated: false, duplicate: true });

    const rejected = await webhookPost(
      new Request("http://127.0.0.1:3001/api/account/stripe/webhook", {
        method: "POST",
        headers: { "stripe-signature": "t=1,v1=bad", "content-type": "application/json" },
        body: payload,
      }),
    );
    assert.equal(rejected.status, 400);

    const paymentPayload = JSON.stringify({
      id: "evt_pi_signed",
      object: "event",
      type: "payment_intent.succeeded",
      data: { object: { id: "pi_signed", object: "payment_intent", status: "succeeded" } },
    });
    const paymentSignature = new Stripe("sk_test_0123456789abcdef").webhooks.generateTestHeaderString({ payload: paymentPayload, secret });
    const payment = await webhookPost(
      new Request("http://127.0.0.1:3001/api/account/stripe/webhook", {
        method: "POST",
        headers: { "stripe-signature": paymentSignature, "content-type": "application/json" },
        body: paymentPayload,
      }),
    );
    assert.equal(payment.status, 200);
    assert.deepEqual(await payment.json(), { updated: false, duplicate: false });
    const stored = await db().select({ id: stripeEvents.id }).from(stripeEvents);
    assert.deepEqual(stored.map((row) => row.id), ["evt_signed_1"]);
  } finally {
    delete process.env.STRIPE_SECRET_KEY;
    delete process.env.STRIPE_WEBHOOK_SECRET;
  }
});
