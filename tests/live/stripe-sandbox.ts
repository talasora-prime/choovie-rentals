// One real pass against the Stripe sandbox. Not part of `npm test`: it needs the test keys from .env and a throwaway database.
//   (source .env.test-dbs; unset STRIPE_SECRET_KEY; node --env-file=.env --import tsx tests/live/stripe-sandbox.ts)
import assert from "node:assert/strict";
import { eq } from "drizzle-orm";
import { db } from "../../src/db";
import { paymentMethods, payments } from "../../src/db/schema";
import { changePlan, startPlan } from "../../src/lib/account/subscription";
import { chargeMember } from "../../src/lib/payments";
import { ensureStripeCustomer, listCards, removeCard, saveCard, startCardSetup } from "../../src/lib/payments/cards";
import { finishPayment } from "../../src/lib/payments/open";
import { stripeCards } from "../../src/lib/payments/stripe-charge";
import { stripe, stripeTestConfigured } from "../../src/lib/stripe";
import { finishDatabase, migrateLoginDatabase } from "../auth/db";
import { addCode, addMember, emptyShop, paymentsOf, plansOf } from "../support/shop";

const done = (what: string) => console.log(`ok  ${what}`);

/** What the card form does in the browser, with one of Stripe's test cards. */
async function putCard(member: string, card: string) {
  const setup = await startCardSetup(member);
  assert.ok(setup.ok, "card setup starts");
  const id = setup.clientSecret.split("_secret_")[0]!;
  const intent = await stripe().setupIntents.confirm(id, { payment_method: card });
  return { id, status: intent.status, saved: await saveCard(member, id) };
}

/** What the card form sends for a payment: a token of a typed card. */
async function typed(card: string): Promise<string> {
  const token = await stripe().testHelpers.confirmationTokens.create({ payment_method: card, setup_future_usage: "off_session" });
  return token.id;
}

async function typedCards() {
  const cleo = await addMember("cleo");
  const wrong = await startPlan(cleo, "cinematic-gold", null, "ctoken_doesnotexist");
  assert.ok(!wrong.ok && wrong.reason === "declined", JSON.stringify(wrong));
  done(`a token Stripe doesn't know: "${wrong.error}"`);
  const no = await startPlan(cleo, "cinematic-gold", null, await typed("pm_card_visa_chargeDeclinedInsufficientFunds"));
  assert.ok(!no.ok && no.reason === "declined");
  assert.deepEqual([await listCards(cleo), await plansOf(cleo)], [[], []]);
  done(`a typed card without money: "${no.error}", nothing kept`);
  const token = await typed("pm_card_visa");
  assert.ok((await startPlan(cleo, "cinematic-gold", null, token)).ok);
  assert.deepEqual((await listCards(cleo)).map((card) => [card.last4, card.isDefault]), [["4242", true]]);
  const reused = await changePlan(cleo, "masterpiece", token);
  assert.ok(!reused.ok && reused.reason === "declined", JSON.stringify(reused));
  done(`a typed card pays and is kept in one step; its token works once: "${reused.error}"`);
  assert.ok((await chargeMember({ memberId: cleo, purpose: "subscription", amountCents: 4999, description: "Cinematic Gold, monthly plan", idempotencyKey: `renewal:${cleo}` })).ok);
  done("the next month is charged to that card without the member");

  const dora = await addMember("dora");
  const asked = await startPlan(dora, "cinematic-gold", null, await typed("pm_card_authenticationRequiredOnSetup"));
  assert.ok(!asked.ok && asked.reason === "confirm" && asked.clientSecret, JSON.stringify({ ...asked, clientSecret: "hidden" }));
  assert.deepEqual([await listCards(dora), await plansOf(dora)], [[], []]);
  done("3155 typed at sign-up: the bank is asked, and nothing is kept before its yes");
  assert.ok(!(await startPlan(dora, "cinematic-gold", null, "ctoken_doesnotexist")).ok);
  const [waiting] = await paymentsOf(dora);
  assert.deepEqual([waiting!.status, (await stripe().paymentIntents.retrieve(waiting!.reference!)).status], ["started", "requires_action"]);
  done("a refused try next to an open bank window: that payment stays open here too");
}

async function main() {
  assert.ok(stripeTestConfigured(), "needs Stripe test keys");
  await migrateLoginDatabase();
  await emptyShop();
  await addCode();
  assert.equal((await stripe().balance.retrieve()).livemode, false);
  const ada = await addMember("ada");

  assert.deepEqual(await Promise.all([ensureStripeCustomer(ada), ensureStripeCustomer(ada)]).then(([a, b]) => a === b), true);
  done("one customer per member, also for two requests at once");

  const none = await startPlan(ada, "cinematic-gold", "20OFF");
  assert.ok(!none.ok && none.reason === "no_card");
  done(`no card yet: "${none.error}"`);

  assert.ok((await putCard(ada, "pm_card_visa")).saved.ok);
  const [visa] = await listCards(ada);
  assert.deepEqual([visa!.brand, visa!.last4, visa!.isDefault], ["visa", "4242", true]);
  done("4242 saved as the default card");

  const both = await Promise.all([startPlan(ada, "cinematic-gold", "20OFF"), startPlan(ada, "cinematic-gold", "20OFF")]);
  assert.ok(both.some((result) => result.ok), JSON.stringify(both));
  assert.ok((await startPlan(ada, "cinematic-gold", "20OFF")).ok);
  const first = (await paymentsOf(ada)).find((row) => row.status === "succeeded")!;
  const intent = await stripe().paymentIntents.retrieve(first.reference!);
  assert.deepEqual([intent.status, intent.amount_received, intent.currency, intent.livemode], ["succeeded", 3999, "usd", false]);
  assert.equal((await plansOf(ada)).length, 1);
  done("first month with 20OFF: $39.99, one payment for two clicks at once");

  const poor = await putCard(ada, "pm_card_visa_chargeDeclinedInsufficientFunds").then(() => "saved", (error: { decline_code?: string }) => error.decline_code);
  assert.equal(poor, "insufficient_funds");
  assert.equal((await listCards(ada)).length, 1);
  done("9995 is refused when it is saved (insufficient funds)");

  // 0341: Stripe saves the card, and every payment is declined.
  assert.ok((await putCard(ada, "pm_card_chargeCustomerFail")).saved.ok);
  const renewal = { memberId: ada, purpose: "subscription", amountCents: 4999, description: "Cinematic Gold, monthly plan", idempotencyKey: `renewal:${first.id}` } as const;
  const refused = await chargeMember(renewal);
  assert.ok(!refused.ok && refused.reason === "declined");
  done(`renewal declined: "${refused.error}"`);
  const [before] = await plansOf(ada);
  assert.equal((await changePlan(ada, "infinite")).ok, false);
  assert.deepEqual(await plansOf(ada), [before]);
  done("a declined plan change changes nothing");

  assert.ok((await putCard(ada, "pm_card_mastercard")).saved.ok);
  assert.ok((await chargeMember(renewal)).ok);
  assert.ok((await chargeMember(renewal)).ok);
  const paid = (await paymentsOf(ada)).filter((row) => row.idempotencyKey === renewal.idempotencyKey);
  assert.equal(paid.length, 1);
  assert.equal((await stripe().paymentIntents.retrieve(paid[0]!.reference!)).amount_received, 4999);
  done("the same renewal goes through with the next card, once: $49.99");

  // A crash after the money was taken: our row still says "started".
  await db().update(payments).set({ status: "started" }).where(eq(payments.id, paid[0]!.id));
  const again = await chargeMember(renewal);
  assert.ok(again.ok);
  assert.equal((await stripe().paymentIntents.list({ customer: intent.customer as string, limit: 100 })).data.filter((one) => one.status === "succeeded" && one.amount === 4999).length, 1);
  done("after a crash the payment is found again, not taken again");

  await chargeMember({ ...renewal, purpose: "shipping", amountCents: 499, idempotencyKey: `shipping:${first.id}` });
  const [lost] = await db().update(payments).set({ status: "started" }).where(eq(payments.idempotencyKey, `shipping:${first.id}`)).returning();
  assert.equal(await finishPayment(lost!), "refunded");
  assert.equal((await stripe().refunds.list({ payment_intent: lost!.reference! })).data[0]!.amount, 499);
  done("a Priority Mail payment without an order is refunded: $4.99");

  const shipping = { ...renewal, purpose: "shipping", amountCents: 499, idempotencyKey: `shipping:${first.id}` } as const;
  assert.equal((await stripe().paymentIntents.retrieve(lost!.reference!)).status, "succeeded");
  assert.equal(await stripeCards.open(shipping, null, false), lost!.reference);
  assert.equal((await stripeCards.read(lost!.reference!)).state, "refunded");
  done("Stripe still calls the refunded payment succeeded and gives it back for the same key. We read it as refunded");
  assert.ok((await chargeMember(shipping)).ok);
  const fresh = (await paymentsOf(ada)).find((row) => row.idempotencyKey === shipping.idempotencyKey)!;
  assert.notEqual(fresh.reference, lost!.reference);
  assert.deepEqual([fresh.status, (await stripeCards.read(fresh.reference!)).state], ["succeeded", "paid"]);
  done("trying again after the refund takes a new payment of $4.99");

  // 3155: needs the bank when it is saved. Here nobody answers the bank, so it is not saved.
  const threeDS = await putCard(ada, "pm_card_authenticationRequiredOnSetup");
  assert.deepEqual([threeDS.status, threeDS.saved.ok], ["requires_action", false]);
  done("0025 0000 3155 is not saved before the bank says yes (the yes is tested in a browser)");

  // A card whose bank asks every time, also for renewals.
  const bey = await addMember("bey");
  const customer = await ensureStripeCustomer(bey);
  const always = await stripe().paymentMethods.attach("pm_card_authenticationRequired", { customer });
  await db().insert(paymentMethods).values({ userId: bey, stripePaymentMethodId: always.id, brand: "visa", last4: "3184", expMonth: 1, expYear: 2030, isDefault: true });
  const asked = await startPlan(bey, "masterpiece", null);
  assert.ok(!asked.ok && asked.reason === "confirm" && asked.clientSecret?.includes("_secret_"), JSON.stringify({ ...asked, clientSecret: "hidden" }));
  assert.equal((await plansOf(bey)).length, 0);
  done("3184 at sign-up: the member is asked to confirm, the plan waits");
  const alone = await chargeMember({ ...renewal, memberId: bey, idempotencyKey: `renewal:${bey}` });
  assert.ok(!alone.ok && alone.reason === "declined");
  done(`3184 at a renewal: "${alone.error}"`);
  const gold = await startPlan(bey, "cinematic-gold", null);
  assert.ok(!gold.ok);
  const cancelled = (await paymentsOf(bey)).find((row) => row.idempotencyKey.includes("masterpiece"))!;
  assert.equal((await stripe().paymentIntents.retrieve(cancelled.reference!)).status, "canceled");
  done("choosing another plan cancels the unfinished payment");

  await typedCards();

  const spare = (await listCards(ada)).at(-1)!;
  assert.ok((await removeCard(ada, spare.id)).ok);
  done("a card can be removed");
}

main()
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(finishDatabase);
