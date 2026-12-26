// The sign-up on /subscribe: what the page shows is what the server charges.
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { payAndChange } from "../../src/app/subscribe/actions";
import { payFirstMonth } from "../../src/app/subscribe/pay";
import { quotePlan as quoteFor, readPlanOf } from "../../src/app/subscribe/read";
import { quoteLines } from "../../src/components/plans/Summary";
import { longDate, startHref } from "../../src/components/plans/words";
import { setSessionMemberForTests } from "../../src/lib/account/member";
import { cancelPlan, pausePlan, startPlan } from "../../src/lib/account/subscription";
import { setClockForTests } from "../../src/lib/clock";
import { planBySlug, plans } from "../../src/lib/plans";
import { finishDatabase, migrateLoginDatabase } from "../auth/db";
import { useFakeCards, usePreviewGateway } from "../support/fake-cards";
import { addCode, addMember, emptyShop, paymentsOf, plansOf } from "../support/shop";

const quotePlan = (one: Parameters<typeof quoteFor>[0], code: string | null, memberId: string | null) => quoteFor(one, code, memberId, new Headers());
const payAndStart = (slug: string, code: string | null, cents: number) => payFirstMonth(new Headers(), slug, code, cents, null);
const plan = (slug: string) => planBySlug(slug)!;
const price = (cents: number) => `$${(cents / 100).toFixed(2)}`;
const paid = async (memberId: string) => (await paymentsOf(memberId)).filter((row) => row.status === "succeeded").map((row) => row.amountCents);

/** A new member, signed in. */
async function signedIn(name?: string) {
  const id = await addMember(name);
  setSessionMemberForTests(id);
  return id;
}

before(() => migrateLoginDatabase());
beforeEach(async () => {
  usePreviewGateway();
  setSessionMemberForTests(null);
  setClockForTests("2027-01-31T18:00:00Z");
  await emptyShop();
});
after(async () => {
  setClockForTests(null);
  setSessionMemberForTests(undefined);
  await finishDatabase();
});

test("amounts and dates on the page are the ones that are charged, for each plan, with and without the code", async () => {
  await addCode();
  for (const { slug, priceCents } of plans) {
    for (const code of [null, "20off"]) {
      const ada = await signedIn(`${slug}-${code}`);
      const quote = await quotePlan(plan(slug), code, ada);
      assert.ok((await payAndStart(slug, code, quote.todayCents)).ok);
      const [row] = await plansOf(ada);
      assert.deepEqual(await paid(ada), [quote.todayCents]);
      assert.equal(row!.currentPeriodEnd!.toISOString(), quote.nextPayment.toISOString());

      const shown = new Map(quoteLines(quote).map((line) => [line.label, line.value]));
      assert.equal(shown.get("Today"), price(quote.todayCents));
      assert.equal(shown.get(`Then each month, from ${longDate(row!.currentPeriodEnd!)}`), price(priceCents));
      if (code) assert.equal(shown.get("Code 20OFF, 20% off"), `-${price(priceCents - quote.todayCents)}`);
    }
  }
});

test("a month that starts on the 31st shows the last day of February", async () => {
  const quote = await quotePlan(plan("masterpiece"), null, null);
  assert.equal(longDate(quote.nextPayment), "February 28, 2027");
});

test("nothing is charged when the page shows another amount than the server", async () => {
  await addCode();
  const ada = await signedIn();
  const answer = await payAndStart("cinematic-gold", null, 3999);
  assert.ok(!answer.ok && answer.reload);
  assert.match(answer.error, /price changed/);
  assert.deepEqual(await paymentsOf(ada), []);
  assert.deepEqual(await plansOf(ada), []);
});

test("a wrong code and a used code say so and leave the normal price", async () => {
  await addCode();
  const ada = await signedIn();
  const wrong = await quotePlan(plan("cinematic-gold"), "NOPE", ada);
  assert.match(wrong.codeError!, /isn't valid/);
  assert.equal(wrong.todayCents, 4999);

  await startPlan(ada, "cinematic-gold", "20OFF");
  await cancelPlan(ada);
  setClockForTests("2027-03-15T18:00:00Z");
  const used = await quotePlan(plan("cinematic-gold"), "20OFF", ada);
  assert.match(used.codeError!, /already used/);
  assert.equal(used.todayCents, 4999);
  assert.ok(!(await payAndStart("cinematic-gold", "20OFF", 3999)).ok);
  assert.deepEqual(await paid(ada), [3999], "only the first month");
});

test("a double click and a second tab start one plan and charge once", async () => {
  const cards = useFakeCards();
  const ada = await signedIn();
  const answers = await Promise.all([1, 2, 3].map(() => payAndStart("masterpiece", null, 6299)));
  assert.ok(answers.some((answer) => answer.ok));
  assert.ok((await payAndStart("masterpiece", null, 6299)).ok, "the old tab gets the same answer");
  assert.deepEqual(await paid(ada), [6299]);
  assert.deepEqual(cards.taken, [6299]);
  assert.equal((await plansOf(ada)).length, 1);
});

test("an old tab with another plan can't start a second one", async () => {
  const ada = await signedIn();
  await payAndStart("masterpiece", null, 6299);
  assert.ok(!(await payAndStart("infinite", null, 12099)).ok);
  assert.deepEqual(await paid(ada), [6299]);
});

test("a refused card starts nothing, and the next try pays once", async () => {
  const cards = useFakeCards();
  const ada = await signedIn();
  cards.mood = "declined";
  const refused = await payAndStart("cinematic-gold", null, 4999);
  assert.ok(!refused.ok && refused.reason === "declined");
  assert.deepEqual(await plansOf(ada), []);
  cards.mood = "ok";
  assert.ok((await payAndStart("cinematic-gold", null, 4999)).ok);
  assert.deepEqual(cards.taken, [4999]);
});

test("changing the plan charges the full new price once; without a login nothing happens", async () => {
  assert.ok(!(await payAndStart("masterpiece", null, 6299)).ok);
  assert.ok(!(await payAndChange("masterpiece", null)).ok);
  const ada = await signedIn();
  assert.ok(!(await payAndChange("masterpiece", null)).ok, "no plan to change");
  await payAndStart("cinematic-gold", null, 4999);
  setClockForTests("2027-02-03T18:00:00Z");
  assert.ok((await payAndChange("masterpiece", null)).ok);
  assert.ok((await payAndChange("masterpiece", null)).ok, "twice changes nothing");
  assert.deepEqual(await paid(ada), [4999, 6299]);
});

test("the page knows running, paused, unpaid, ending and ended plans", async () => {
  const ada = await addMember();
  assert.deepEqual(await readPlanOf(ada), { live: null, unpaid: null, ended: null });
  await startPlan(ada, "cinematic-gold", null);
  assert.equal((await readPlanOf(ada)).live?.status, "active");
  await pausePlan(ada);
  assert.equal((await readPlanOf(ada)).live?.status, "paused");

  const bea = await addMember("bea");
  await startPlan(bea, "masterpiece", null);
  const cleo = await addMember("cleo");
  await startPlan(cleo, "infinite", null);
  await cancelPlan(cleo);
  assert.equal((await readPlanOf(cleo)).live?.cancelAtPeriodEnd, true);

  setClockForTests("2027-03-20T18:00:00Z");
  assert.equal((await readPlanOf(bea)).unpaid?.amountCents, 6299);
  const over = await readPlanOf(cleo);
  assert.equal(over.live, null);
  assert.equal(over.ended?.plan.slug, "infinite");
  assert.equal(longDate(over.ended!.at!), "February 28, 2027");
});

test("the plan and the code stay in the address", () => {
  assert.equal(startHref("masterpiece", "20OFF"), "/subscribe/start?plan=masterpiece&code=20OFF");
  assert.equal(new URL(startHref("masterpiece", "a&plan=infinite"), "http://x").searchParams.get("plan"), "masterpiece");
});
