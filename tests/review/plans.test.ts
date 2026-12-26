// Independent review: money for plans. Renewals, changes, codes, races and lost answers, against a Stripe that remembers.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, afterEach, before, beforeEach, test } from "node:test";
import { eq } from "drizzle-orm";
import { db } from "../../src/db";
import { cartLines, discCopies, discountCodes, discountRedemptions, payments, rentalOrders, subscriptions } from "../../src/db/schema";
import { receiveStripeEvent } from "../../src/lib/account/stripe-events";
import { cancelPlan, changePlan, keepPlan, pausePlan, payUnpaidMonth, resumePlan, startPlan } from "../../src/lib/account/subscription";
import { placeOrder, type CheckoutInput } from "../../src/lib/checkout/service";
import { setClockForTests } from "../../src/lib/clock";
import { gatewayName } from "../../src/lib/payments";
import { finishOpenPayments, finishPayment } from "../../src/lib/payments/open";
import { runDaily } from "../../src/lib/rentals/jobs";
import { readRentalState } from "../../src/lib/rentals/state";
import { stripe, stripeTestConfigured } from "../../src/lib/stripe";
import { disc, emptyEverything, finish, migrateTestDatabase, paymentsOf, person, subscribe, type TestDisc } from "../staff/fixtures";
import { stripeGone, stripeStandIn } from "./stripe-stand-in";

const START = "2027-02-10T16:00:00Z";
before(migrateTestDatabase);
beforeEach(async () => { await emptyEverything(); setClockForTests(START); stripeGone(); });
afterEach(stripeGone);
after(finish);

const liveOf = async (memberId: string) => (await db().select().from(subscriptions).where(eq(subscriptions.userId, memberId)))[0]!;
const addCode = (over: Partial<typeof discountCodes.$inferInsert> = {}) => db().insert(discountCodes).values({ code: "20OFF", percentOff: 20, ...over }).returning();
const daily = async (at: string) => { setClockForTests(at); const run = await runDaily(); assert.ok(run.ran); return run.result; };
const event = (type: string, id: string, eventId = `evt_${randomUUID()}`) => ({ id: eventId, type, data: { object: { id } } });
/** A plan that is due for renewal at START. */
const due = (memberId: string) => subscribe(memberId, { gateway: "stripe", currentPeriodStart: new Date("2027-01-10T16:00:00Z"), currentPeriodEnd: new Date(START), ordersCountedFrom: new Date("2027-01-10T16:00:00Z"), createdAt: new Date("2027-01-10T16:00:00Z") });
const address = { fullName: "Ada Member", line1: "1 Main St", line2: "", city: "Milwaukee", region: "WI", postalCode: "53202", phone: "" };
async function cartOf(memberId: string, films: TestDisc[]) {
  await db().delete(cartLines).where(eq(cartLines.memberId, memberId));
  for (const film of films) await db().insert(cartLines).values({ memberId, slug: film.slug, title: film.name, format: film.format });
}
/** This film and five others: an order must be full. */
const orderWith = async (film: TestDisc) => [film, ...(await Promise.all(Array.from({ length: 5 }, (_, i) => disc(`Filler ${i}`, { copies: 3 }))))];
const checkout = (films: TestDisc[], over: Partial<CheckoutInput> = {}): CheckoutInput => ({ key: randomUUID(), discIds: films.map((one) => one.id), service: "priority", shownCents: 499, shipping: address, billing: null, notes: "", termsAccepted: true, ...over });

test("live keys are refused everywhere", () => {
  for (const key of [`sk_live_${"x".repeat(24)}`, `rk_live_${"x".repeat(24)}`, "", "sk_test_", `sk_live_sk_test_${"x".repeat(24)}`]) {
    process.env.PAYMENTS_MODE = "stripe";
    process.env.STRIPE_SECRET_KEY = key;
    assert.equal(stripeTestConfigured(), false, key);
    assert.equal(gatewayName(), "off");
    assert.throws(() => stripe(), /test key/);
  }
});

for (const cards of [false, true]) {
  const how = cards ? "Stripe" : "preview";
  test(`${how}: ten clicks on Start are one plan, one payment, one use of the code`, async () => {
    const stand = cards ? stripeStandIn() : null;
    const member = await person();
    await addCode();
    const results = await Promise.all(Array.from({ length: 10 }, () => startPlan(member.id, "cinematic-gold", "20off")));
    assert.ok(results.some((one) => one.ok), JSON.stringify(results));
    assert.deepEqual((await paymentsOf(member.id)).map((one) => [one.amountCents, one.status]), [[3999, "succeeded"]]);
    assert.equal((await db().select().from(discountCodes))[0]!.uses, 1);
    if (stand) assert.equal(stand.keptCents(), 3999);
  });

  test(`${how}: eight members want the last use of a code: one gets it, the others pay nothing`, async () => {
    const stand = cards ? stripeStandIn() : null;
    await addCode({ maxUses: 3, uses: 2 });
    const members = await Promise.all(Array.from({ length: 8 }, () => person()));
    const results = await Promise.all(members.map((one) => startPlan(one.id, "masterpiece", "20OFF")));
    assert.equal(results.filter((one) => one.ok).length, 1);
    assert.equal((await db().select().from(subscriptions)).length, 1);
    assert.equal((await db().select().from(discountRedemptions)).length, 1);
    if (stand) assert.equal(stand.keptCents(), 5039);
  });

  test(`${how}: two tabs change the same month to two plans at once: one is paid`, async () => {
    const member = await person();
    await startPlan(member.id, "cinematic-gold", null);
    setClockForTests("2027-02-15T16:00:00Z");
    const stand = cards ? stripeStandIn() : null;
    await Promise.all(["masterpiece", "infinite", "masterpiece", "infinite", "masterpiece"].map((plan) => changePlan(member.id, plan)));
    const paid = (await paymentsOf(member.id)).filter((one) => one.status === "succeeded" && one.idempotencyKey.startsWith("plan:month"));
    // Every paid change must have started from the month before it: no two for the same month.
    const months = paid.map((one) => one.idempotencyKey.split(":").slice(4).join(":"));
    assert.equal(new Set(months).size, months.length, `paid from the same month: ${paid.map((one) => `${one.description} ${one.amountCents}`).join(", ")}`);
    if (stand) assert.equal(stand.keptCents(), paid.reduce((sum, one) => sum + one.amountCents, 0));
  });
}

test("the same code twice: also after cancelling and starting again", async () => {
  const member = await person();
  await addCode();
  assert.ok((await startPlan(member.id, "cinematic-gold", "20OFF")).ok);
  await cancelPlan(member.id);
  setClockForTests("2027-03-11T16:00:00Z");
  assert.equal((await startPlan(member.id, "cinematic-gold", "20OFF")).ok, false);
});

test("a pause over three months costs nothing, resuming pays one month", async () => {
  const member = await person();
  await startPlan(member.id, "cinematic-gold", null);
  await pausePlan(member.id);
  for (const day of ["2027-03-10T17:00:00Z", "2027-04-10T17:00:00Z", "2027-05-10T17:00:00Z"]) await daily(day);
  assert.equal((await paymentsOf(member.id)).length, 1);
  assert.ok((await resumePlan(member.id, 12099)).ok);
  await daily("2027-05-11T17:00:00Z");
  assert.equal((await paymentsOf(member.id)).length, 2);
});

test("cancelled, kept, cancelled, then the job: no renewal, plan over", async () => {
  const member = await person();
  await startPlan(member.id, "cinematic-gold", null);
  await cancelPlan(member.id); await keepPlan(member.id); await cancelPlan(member.id);
  await daily("2027-03-10T17:00:00Z");
  assert.equal((await paymentsOf(member.id)).length, 1);
  assert.equal((await readRentalState(member.id)).subscription, null);
});

test("Stripe took the money, the answer was lost, the member clicks again: paid once, plan starts", async () => {
  const [stand, member] = [stripeStandIn(), await person()];
  stand.mode = "answer lost";
  const first = await startPlan(member.id, "cinematic-gold", null);
  assert.equal(!first.ok && first.reason, "no_answer");
  assert.equal((await db().select().from(subscriptions)).length, 0);
  stand.mode = "ok";
  assert.ok((await startPlan(member.id, "cinematic-gold", null)).ok);
  assert.equal(stand.keptCents(), 4999);
});

test("Stripe took the money, the answer was lost, the member picks another plan: still paid for one plan only", async () => {
  const [stand, member] = [stripeStandIn(), await person()];
  stand.mode = "answer lost";
  await startPlan(member.id, "cinematic-gold", null);
  stand.mode = "ok";
  await startPlan(member.id, "infinite", null);
  assert.equal(stand.keptCents(), 4999);
  assert.equal((await readRentalState(member.id)).subscription?.plan.slug, "cinematic-gold");
});

test("the bank asks: webhook, a repeated webhook and the member's page together start one plan", async () => {
  const [stand, member] = [stripeStandIn(), await person()];
  stand.mode = "confirm";
  const first = await startPlan(member.id, "cinematic-gold", null);
  assert.equal(!first.ok && first.reason, "confirm");
  assert.equal((await db().select().from(subscriptions)).length, 0);
  const [intent] = stand.all();
  stand.confirm(intent!.id);
  await Promise.all([receiveStripeEvent(event("payment_intent.succeeded", intent!.id, "evt_1")), receiveStripeEvent(event("payment_intent.succeeded", intent!.id, "evt_1")), startPlan(member.id, "cinematic-gold", null)]);
  assert.equal((await db().select().from(subscriptions)).length, 1);
  assert.equal(stand.keptCents(), 4999);
  assert.equal((await paymentsOf(member.id)).length, 1);
});

test("Priority Mail: ten clicks are one order and one $4.99; another member's order is not touched", async () => {
  const [stand, member, films] = [stripeStandIn(), await person(), await orderWith(await disc("Alien", { copies: 3 }))];
  await subscribe(member.id, { currentPeriodStart: new Date("2027-02-01T00:00:00Z"), currentPeriodEnd: new Date("2027-03-01T00:00:00Z"), ordersCountedFrom: new Date("2027-02-01T00:00:00Z") });
  await cartOf(member.id, films);
  const input = checkout(films);
  const results = await Promise.all(Array.from({ length: 10 }, () => placeOrder(member, input)));
  assert.ok(results.every((one) => one.ok), JSON.stringify(results.find((one) => !one.ok)));
  assert.equal((await db().select().from(rentalOrders)).length, 1);
  assert.equal(stand.keptCents(), 499);
});

test("Priority Mail paid at the bank, then the last copy is gone: no order, and the money goes back", async () => {
  const [stand, a, b, films] = [stripeStandIn(), await person(), await person(), await orderWith(await disc("Alien", { copies: 1 }))];
  for (const one of [a, b]) {
    await subscribe(one.id, { currentPeriodStart: new Date("2027-02-01T00:00:00Z"), currentPeriodEnd: new Date("2027-03-01T00:00:00Z"), ordersCountedFrom: new Date("2027-02-01T00:00:00Z") });
    await cartOf(one.id, films);
  }
  stand.mode = "confirm";
  const input = checkout(films);
  const asked = await placeOrder(a, input);
  assert.equal(!asked.ok && asked.code, "confirm");
  assert.ok((await placeOrder(b, checkout(films, { service: "ground" }))).ok, "nothing stays reserved while the bank asks");
  stand.confirm(stand.all()[0]!.id);
  const late = await placeOrder(a, input);
  assert.equal(!late.ok && late.code, "out_of_stock");
  await finishOpenPayments(new Date("2027-02-10T18:00:00Z"));
  assert.equal(stand.keptCents(), 0);
});

test("a renewal whose answer got lost is not charged again the next day", async () => {
  const [stand, member] = [stripeStandIn(), await person()];
  await due(member.id);
  stand.mode = "answer lost";
  await daily("2027-02-10T17:00:00Z");
  stand.mode = "ok";
  await daily("2027-02-11T17:00:00Z");
  assert.equal(stand.keptCents(), 4999);
  assert.equal((await liveOf(member.id)).currentPeriodEnd?.toISOString(), "2027-03-10T16:00:00.000Z");
});

// ---- findings, fixed since: they stay as a guard

test("the daily job refunds Priority Mail that was paid at the bank without an order", async () => {
  const [stand, member, films] = [stripeStandIn(), await person(), await orderWith(await disc("Alien", { copies: 1 }))];
  await subscribe(member.id, { currentPeriodStart: new Date("2027-02-01T00:00:00Z"), currentPeriodEnd: new Date("2027-03-01T00:00:00Z"), ordersCountedFrom: new Date("2027-02-01T00:00:00Z") });
  await cartOf(member.id, films);
  stand.mode = "confirm";
  const asked = await placeOrder(member, checkout(films));
  assert.equal(!asked.ok && asked.code, "confirm");
  stand.confirm(stand.all()[0]!.id); // and then the browser is closed
  stand.mode = "ok";
  await daily("2027-02-11T17:00:00Z");
  assert.equal(stand.keptCents(), 0);
});

test("the member changes the plan while the job renews the old one: one is paid", async () => {
  const [stand, member] = [stripeStandIn(), await person()];
  await due(member.id);
  setClockForTests("2027-02-10T17:00:00Z");
  // The change holds the member lock while its card is charged. The job has read the old plan by then, and waits.
  let job: Promise<unknown> | null = null;
  stand.during = async (intent) => {
    if (!intent.key.startsWith("plan:month") || job) return;
    job = runDaily();
    await new Promise((resolve) => setTimeout(resolve, 700));
  };
  assert.ok((await changePlan(member.id, "masterpiece")).ok);
  await job;
  assert.equal(stand.keptCents(), 6299, `kept ${stand.keptCents()} cents: ${stand.all().map((one) => `${one.key.split(":")[0]} ${one.cents} ${one.state}`).join(", ")}`);
});

test("the renewal was paid but its answer lost, then the member changes or cancels: the month is given or the money goes back", async () => {
  for (const act of [(id: string) => changePlan(id, "masterpiece"), (id: string) => cancelPlan(id)]) {
    await emptyEverything();
    const [stand, member] = [stripeStandIn(), await person()];
    await due(member.id);
    stand.mode = "answer lost";
    await daily("2027-02-10T17:00:00Z");
    stand.mode = "ok";
    if (!(await act(member.id)).ok) assert.ok((await act(member.id)).ok); // the first try may only finish the old payment
    for (const day of ["2027-02-11T17:00:00Z", "2027-02-12T17:00:00Z"]) await daily(day);
    await finishOpenPayments(new Date("2027-02-13T17:00:00Z"));
    const renewal = stand.all().find((one) => one.key.startsWith("renewal:"))!;
    const [row] = (await db().select().from(payments)).filter((one) => one.idempotencyKey.startsWith("renewal:"));
    assert.ok(renewal.refunded || row!.status === "succeeded", `$49.99 taken, not refunded, saved as "${row!.status}"`);
  }
});

test("after four declined days a good card pays the month", async () => {
  const [stand, member] = [stripeStandIn(), await person()];
  await due(member.id);
  stand.mode = "declined";
  for (const day of [10, 11, 12, 13]) await daily(`2027-02-${day}T17:00:00Z`);
  stand.mode = "ok"; // the member added a new card
  assert.ok((await resumePlan(member.id, 12099)).ok);
  for (const day of [14, 15, 20]) await daily(`2027-02-${day}T17:00:00Z`);
  const row = await liveOf(member.id);
  assert.ok(row.currentPeriodEnd! > new Date("2027-02-20T17:00:00Z") || row.status !== "active", `${row.status}, paid until ${row.currentPeriodEnd?.toISOString()}`);
});

test("a 100% code starts a plan", async () => {
  const member = await person();
  await addCode({ code: "FREEMONTH", percentOff: 100 });
  const result = await startPlan(member.id, "cinematic-gold", "FREEMONTH");
  assert.ok(result.ok, JSON.stringify(result));
});

test("the job was off for three months: one month is charged, not three", async () => {
  const member = await person();
  await startPlan(member.id, "cinematic-gold", null);
  await daily("2027-05-12T17:00:00Z");
  assert.ok((await paymentsOf(member.id)).length <= 2, `${(await paymentsOf(member.id)).length - 1} renewals in one run`);
});

// ---- the ways to pay a late month, and codes for a free one

for (const first of ["member", "job"] as const) {
  test(`a declined month: the member pays while the job tries again, ${first} first: paid once`, async () => {
    const [stand, member] = [stripeStandIn(), await person()];
    await due(member.id);
    stand.mode = "declined";
    await daily("2027-02-10T17:00:00Z");
    stand.mode = "ok";
    setClockForTests("2027-02-11T17:00:00Z");
    let other: Promise<unknown> | null = null;
    stand.during = async () => {
      if (other) return;
      other = first === "member" ? runDaily() : payUnpaidMonth(member.id);
      await new Promise((resolve) => setTimeout(resolve, 700));
    };
    await (first === "member" ? payUnpaidMonth(member.id) : runDaily());
    await other;
    assert.equal(stand.keptCents(), 4999, stand.all().map((one) => `${one.key.slice(-10)} ${one.cents} ${one.state}`).join(", "));
    assert.equal((await liveOf(member.id)).currentPeriodEnd?.toISOString(), "2027-03-10T16:00:00.000Z");
  });
}

test("ten clicks on paying a late month: paid once, and orders work again", async () => {
  const [stand, member] = [stripeStandIn(), await person()];
  await due(member.id);
  stand.mode = "declined";
  for (const day of [10, 11, 12, 13]) await daily(`2027-02-${day}T17:00:00Z`);
  stand.mode = "ok";
  setClockForTests("2027-02-20T17:00:00Z");
  await Promise.all(Array.from({ length: 10 }, (_, i) => (i % 2 ? payUnpaidMonth(member.id) : resumePlan(member.id, 12099))));
  await daily("2027-02-21T17:00:00Z");
  assert.equal(stand.keptCents(), 4999);
  assert.equal((await liveOf(member.id)).currentPeriodEnd?.toISOString(), "2027-03-20T17:00:00.000Z");
});

test("a member who signed up on the 31st gets the same month from the job and from paying it themselves", async () => {
  const ends: string[] = [];
  for (const pays of ["job", "member"] as const) {
    await emptyEverything();
    const [stand, member] = [stripeStandIn(), await person()];
    await subscribe(member.id, { gateway: "stripe", currentPeriodStart: new Date("2027-01-31T16:00:00Z"), currentPeriodEnd: new Date("2027-02-28T16:00:00Z"), ordersCountedFrom: new Date("2027-01-31T16:00:00Z"), createdAt: new Date("2027-01-31T16:00:00Z") });
    if (pays === "member") { stand.mode = "declined"; await daily("2027-02-28T17:00:00Z"); stand.mode = "ok"; assert.ok((await payUnpaidMonth(member.id)).ok); }
    else await daily("2027-02-28T17:00:00Z");
    ends.push((await liveOf(member.id)).currentPeriodEnd!.toISOString());
  }
  assert.equal(ends[1], ends[0]);
});

for (const cards of [false, true]) {
  test(`${cards ? "Stripe" : "preview"}: a free month: ten clicks are one plan, and the last use goes to one of eight`, async () => {
    if (cards) stripeStandIn();
    await addCode({ code: "FREEMONTH", percentOff: 100, maxUses: 1 });
    const one = await person();
    await Promise.all(Array.from({ length: 10 }, () => startPlan(one.id, "cinematic-gold", "FREEMONTH")));
    assert.equal((await db().select().from(subscriptions)).length, 1);
    assert.equal((await db().select().from(discountCodes))[0]!.uses, 1);
    await emptyEverything();
    await addCode({ code: "FREEMONTH", percentOff: 100, maxUses: 1 });
    const many = await Promise.all(Array.from({ length: 8 }, () => person()));
    const results = await Promise.all(many.map((member) => startPlan(member.id, "cinematic-gold", "FREEMONTH")));
    assert.equal(results.filter((result) => result.ok).length, 1, JSON.stringify(results));
    assert.equal((await db().select().from(subscriptions)).length, 1);
    assert.equal((await db().select().from(payments)).length, 0);
  });
}

test("FINDING: Stripe is away for five days, that counts as four declined tries, and the plan never renews by itself again", async () => {
  const [stand, member] = [stripeStandIn(), await person()];
  await due(member.id);
  stand.mode = "unreachable";
  for (const day of [10, 11, 12, 13, 14]) await daily(`2027-02-${day}T17:00:00Z`);
  stand.mode = "ok";
  for (const day of [15, 16, 17]) await daily(`2027-02-${day}T17:00:00Z`);
  assert.equal(stand.keptCents(), 4999);
  assert.ok((await liveOf(member.id)).currentPeriodEnd! > new Date("2027-03-01T00:00:00Z"));
});

test("FINDING: a refunded payment buys Priority Mail when the member tries again from the same page", async () => {
  const [stand, a, b, films] = [stripeStandIn(), await person(), await person(), await orderWith(await disc("Alien", { copies: 1 }))];
  for (const one of [a, b]) {
    await subscribe(one.id, { currentPeriodStart: new Date("2027-02-01T00:00:00Z"), currentPeriodEnd: new Date("2027-03-01T00:00:00Z"), ordersCountedFrom: new Date("2027-02-01T00:00:00Z") });
    await cartOf(one.id, films);
  }
  stand.mode = "confirm";
  const input = checkout(films);
  await placeOrder(a, input);
  const other = await placeOrder(b, checkout(films, { service: "ground" }));
  stand.confirm(stand.all()[0]!.id);
  assert.equal((await placeOrder(a, input)).ok, false, "out of stock");
  setClockForTests("2027-02-10T18:00:00Z");
  assert.equal((await finishOpenPayments()).refunded, 1);
  // The copy is free again, and the member still has the page open.
  assert.ok(other.ok);
  await db().delete(rentalOrders).where(eq(rentalOrders.id, other.orderId));
  await db().update(discCopies).set({ status: "available" });
  stand.mode = "ok"; // Stripe answers a repeated idempotency key with the first payment, for a day at least
  const again = await placeOrder(a, input);
  assert.equal(stand.keptCents(), again.ok ? 499 : 0, `order placed: ${again.ok}, kept ${stand.keptCents()} cents`);
});

test("FINDING: the job and the member finish the same open payment at once: the refunded payment stays open and the plan can never be changed again", async () => {
  const [stand, member] = [stripeStandIn(), await person()];
  await due(member.id);
  stand.mode = "answer lost";
  await daily("2027-02-10T17:00:00Z");
  stand.mode = "ok";
  await pausePlan(member.id);
  const [row] = await paymentsOf(member.id);
  // Both have read the row while it was open. Here one after the other, so it fails every time; the storm test finds it by chance.
  for (let i = 0; i < 2; i += 1) await finishPayment(row!).catch(() => null);
  assert.ok(stand.all()[0]!.refunded);
  await assert.doesNotReject(resumePlan(member.id, 12099));
  await assert.doesNotReject(changePlan(member.id, "masterpiece"));
  assert.equal((await paymentsOf(member.id)).some((one) => one.status === "started"), false, "a refunded payment is still open");
});
