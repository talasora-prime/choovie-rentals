import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { eq } from "drizzle-orm";
import { db } from "../../src/db";
import { plans as planTable, shipments, subscriptions } from "../../src/db/schema";
import { POST as addressPost } from "../../src/app/api/account/addresses/route";
import { GET as accountGet } from "../../src/app/api/account/route";
import { POST as subscriptionPost } from "../../src/app/api/account/subscription/route";
import { parseAddress, saveAddress } from "../../src/lib/account/addresses";
import { listMemberOrders } from "../../src/lib/account/orders";
import { savePaymentMethod, listPaymentMethods } from "../../src/lib/account/payment-methods";
import { readMemberPlanStatus } from "../../src/lib/account/plan-status";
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
  await db().insert(shipments).values({ userId: ada, status: "queued" });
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
