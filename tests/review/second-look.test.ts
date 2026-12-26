// The second look at money, returns and stock, December 26, 2026. Each test here failed before its fix, or tries what two people do at once.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, beforeEach, test } from "node:test";
import { eq } from "drizzle-orm";
import { db } from "../../src/db";
import { cartLines, discCopies, discIssues, rentalOrderLines, stripeEvents, titles } from "../../src/db/schema";
import { receiveStripeEvent } from "../../src/lib/account/stripe-events";
import { resumePlan, startPlan } from "../../src/lib/account/subscription";
import { chargeMember } from "../../src/lib/payments";
import { relatedTitles } from "../../src/lib/catalog/queries";
import { placeOrder } from "../../src/lib/checkout/service";
import { setClockForTests, shopDayAfter } from "../../src/lib/clock";
import { cancelBeforeShipping } from "../../src/lib/rentals/cancel";
import { waiveFee } from "../../src/lib/rentals/fees";
import { chargeMissingDiscs, checkInDisc, markDelivered, markManyDelivered, packScan, returnScanned, shipBox } from "../../src/lib/rentals/fulfilment";
import { runDaily } from "../../src/lib/rentals/jobs";
import { copyMissing, shipWithoutDisc } from "../../src/lib/rentals/left-out";
import { readRentalState } from "../../src/lib/rentals/state";
import { boxesWithMissingDiscs } from "../../src/lib/staff/boxes";
import { useFakeCards, usePreviewGateway } from "../support/fake-cards";
import { audits, boxFor, copyStatus, deliveredBox, disc, emptyEverything, feesOf, finish, mailsOf, migrateTestDatabase, paymentsOf, person, readBox, secondDatabase, subscribe, tracking } from "../staff/fixtures";

const loud = console.error;
before(migrateTestDatabase);
beforeEach(async () => {
  usePreviewGateway();
  await emptyEverything();
  await db().delete(stripeEvents);
  setClockForTests("2027-02-01T16:00:00Z");
  console.error = () => {};
});
after(async () => {
  console.error = loud;
  usePreviewGateway();
  await finish();
});

const DELIVERED = new Date("2027-02-10T18:00:00Z");
const onDay = (day: number) => setClockForTests(`${shopDayAfter(DELIVERED, day)}T16:00:00Z`);
async function runOnDay(day: number) {
  onDay(day);
  const run = await runDaily();
  assert.ok(run.ran);
  assert.equal(run.result.errors, 0);
  return run.result;
}
const plansOf = async (memberId: string) => (await readRentalState(memberId)).subscription;

// Money

test("the bank waits in one tab, the same card details arrive again from another: the money that the bank then takes still buys the plan", async () => {
  const cards = useFakeCards();
  const ada = await person();
  cards.mood = "confirm";
  const asked = await startPlan(ada.id, "cinematic-gold", null, "ctoken_1");
  assert.ok(!asked.ok && asked.reason === "confirm");
  const again = await startPlan(ada.id, "cinematic-gold", null, "ctoken_1");
  assert.ok(!again.ok && again.reason === "declined");
  const [reference] = [...cards.intents.keys()];
  cards.confirm(reference!);
  await receiveStripeEvent({ id: "evt_1", type: "payment_intent.succeeded", data: { object: { id: reference! } } });
  assert.deepEqual([cards.taken, (await plansOf(ada.id))?.plan.slug, (await paymentsOf(ada.id)).map((row) => row.status)], [[4999], "cinematic-gold", ["succeeded"]]);
});

test("the same without Stripe's message: the payment stays open, so the daily job starts the plan, and choosing another plan closes it", async () => {
  const cards = useFakeCards();
  for (const paysAtTheBank of [true, false]) {
    await emptyEverything();
    setClockForTests("2027-02-01T16:00:00Z");
    cards.intents.clear();
    const ada = await person();
    cards.mood = "confirm";
    const token = `ctoken_bank_${paysAtTheBank}`;
    for (const _click of [1, 2]) await startPlan(ada.id, "cinematic-gold", null, token);
    const [reference] = [...cards.intents.keys()];
    if (paysAtTheBank) {
      cards.confirm(reference!);
      setClockForTests("2027-02-01T18:00:00Z");
      const run = await runDaily();
      assert.ok(run.ran && run.result.paymentsApplied === 1);
      assert.deepEqual([(await plansOf(ada.id))?.plan.slug, cards.taken], ["cinematic-gold", [4999]]);
    } else {
      cards.mood = "ok";
      assert.ok((await startPlan(ada.id, "masterpiece", null, "ctoken_2")).ok);
      assert.equal(cards.intents.get(reference!)!.cancelled, true, "the bank's window can't pay it any more");
      assert.deepEqual(cards.taken, [6299]);
    }
  }
});

test("Stripe says paid about a payment we called failed: a plan starts, Priority Mail without an order goes back", async () => {
  const cards = useFakeCards();
  const ada = await person();
  cards.mood = "declined";
  await startPlan(ada.id, "cinematic-gold", null, "ctoken_1");
  await chargeMember({ memberId: ada.id, purpose: "shipping", amountCents: 499, description: "Priority Mail", idempotencyKey: `shipping:${ada.id}:x` });
  assert.deepEqual((await paymentsOf(ada.id)).map((row) => row.status), ["failed", "failed"]);
  for (const reference of cards.intents.keys()) {
    cards.confirm(reference);
    await receiveStripeEvent({ id: `evt_${reference}`, type: "payment_intent.succeeded", data: { object: { id: reference } } });
  }
  assert.equal((await plansOf(ada.id))?.plan.slug, "cinematic-gold");
  setClockForTests("2027-02-01T18:00:00Z");
  await runDaily();
  assert.deepEqual([cards.taken, cards.refunds], [[4999], 1]);
});

const ADDRESS = { fullName: "Ada Lovelace", line1: "1 Main St", line2: "", city: "Milwaukee", region: "WI", postalCode: "53202", phone: "" };
async function sixInCart(memberId: string, from: string) {
  const films = await Promise.all(Array.from({ length: 6 }, (_, i) => disc(`${from} ${i}`)));
  await db().insert(cartLines).values(films.map((film) => ({ memberId, slug: film.slug, title: film.name, format: film.format })));
  return films.map((film) => film.id);
}

test("the page said Priority Mail is paid for this box; staff cancel the box; the button never charges $4.99 that nobody saw", async () => {
  const cards = useFakeCards();
  const [staff, ada] = [await person("staff"), await person()];
  await subscribe(ada.id, { currentPeriodStart: new Date("2027-01-20T00:00:00Z"), currentPeriodEnd: new Date("2027-02-20T00:00:00Z") });
  const order = (discIds: string[], shownCents: number) => placeOrder(ada, { key: randomUUID(), discIds, service: "priority", shipping: ADDRESS, billing: null, notes: "", termsAccepted: true, shownCents });
  assert.ok((await order(await sixInCart(ada.id, "One"), 499)).ok);
  const box = (await readRentalState(ada.id)).live[0]!;
  assert.ok((await cancelBeforeShipping(staff, { boxId: box.id, reason: "The member asked" })).ok);
  const second = await sixInCart(ada.id, "Two");
  const refused = await order(second, 0);
  assert.ok(!refused.ok && refused.code === "cart_changed", JSON.stringify(refused));
  assert.deepEqual(cards.taken, [499], "only the first box");
  assert.ok((await order(second, 499)).ok);
});

test("the dialog said resuming costs nothing; the paid month ended while it was open; nothing is charged before the member sees the price", async () => {
  const cards = useFakeCards();
  const ada = await person();
  await subscribe(ada.id, { status: "paused", currentPeriodStart: new Date("2027-01-02T00:00:00Z"), currentPeriodEnd: new Date("2027-02-02T00:00:00Z") });
  setClockForTests("2027-02-02T00:05:00Z");
  const refused = await resumePlan(ada.id, 0);
  assert.ok(!refused.ok && /\$49\.99/.test(refused.error), JSON.stringify(refused));
  assert.deepEqual([cards.taken, (await plansOf(ada.id))!.status], [[], "paused"]);
  assert.ok((await resumePlan(ada.id, 4999)).ok);
  assert.deepEqual(cards.taken, [4999]);
});

// Returns

test("staff waived one disc by hand; the button for a return that never arrived charges the others, not that one", async () => {
  const [staff, member] = [await person("staff"), await person()];
  const box = await deliveredBox(member.id, [[await disc("Alien"), await disc("Brazil")]], DELIVERED);
  for (const day of [16, 22, 60]) await runOnDay(day);
  const alien = (await feesOf(member.id)).find((fee) => /Alien/.test(fee.reason))!;
  assert.ok((await waiveFee(staff, { feeId: alien.id, reason: "Lost in the mail, not their fault" })).ok);
  assert.ok((await returnScanned(staff, { boxId: box.id })).ok);
  onDay(70);
  assert.ok((await chargeMissingDiscs(staff, box.id)).ok);
  assert.deepEqual((await feesOf(member.id)).filter((fee) => fee.kind === "replacement").map((fee) => [/Alien/.test(fee.reason) ? "Alien" : "Brazil", fee.status]), [["Alien", "waived"], ["Brazil", "notified"]]);
  assert.doesNotMatch(JSON.stringify((await mailsOf(member.id, "purchase_notice")).at(-1)!.data), /Alien/);
});

/** A box with two ordered discs and the free replacement for an older one, delivered on day 0. */
async function boxWithReplacement() {
  const [staff, member] = [await person("staff"), await person()];
  const heat = await disc("Heat", { copies: 2 });
  const old = await deliveredBox(member.id, [[heat]], new Date("2027-01-20T18:00:00Z"));
  await db().insert(discIssues).values({ memberId: member.id, lineId: old.lines[0]!.lineId, copyId: old.lines[0]!.copyId });
  await checkInDisc(staff, { code: old.lines[0]!.code, condition: "damaged" });
  const box = await boxFor(member.id, [[await disc("Alien"), await disc("Brazil")]], { status: "ready", ordersNeeded: 1 });
  const spare = heat.copies.find((copy) => copy.id !== old.lines[0]!.copyId)!.code;
  const [alien, brazil] = box.lines.map((line) => line.code) as [string, string];
  for (const code of [alien, brazil, spare]) assert.ok((await packScan(staff, { boxId: box.id, code })).ok);
  assert.ok((await shipBox(staff, { boxId: box.id, tracking: tracking() })).ok);
  setClockForTests(DELIVERED);
  assert.ok((await markDelivered(staff, { boxId: box.id })).ok);
  const back = async (code: string) => assert.ok((await checkInDisc(staff, { code, condition: "ok" })).ok);
  return { staff, member, box, alien, brazil, spare, back };
}

test("only the free replacement came back first: a USPS scan of a second package stops the clock", async () => {
  const { staff, member, box, spare, back } = await boxWithReplacement();
  onDay(20);
  await back(spare);
  onDay(25);
  assert.equal((await readRentalState(member.id)).shippingPaused, true);
  assert.ok((await returnScanned(staff, { boxId: box.id })).ok);
  assert.equal((await readRentalState(member.id)).shippingPaused, false);
  assert.deepEqual(await boxesWithMissingDiscs(), []);
  assert.equal((await runOnDay(26)).overdue, 0);
});

test("the second package held only the free replacement: the clock counts on for the disc that is still missing", async () => {
  const { staff, member, box, alien, spare, back } = await boxWithReplacement();
  onDay(10);
  await back(alien);
  onDay(12);
  assert.ok((await returnScanned(staff, { boxId: box.id })).ok);
  assert.deepEqual(await boxesWithMissingDiscs(), []);
  onDay(15);
  await back(spare);
  assert.deepEqual((await boxesWithMissingDiscs()).map((row) => row.discs.map((one) => one.name)), [["Brazil"]]);
  assert.equal((await runOnDay(16)).reminders, 1);
  assert.deepEqual(((await mailsOf(member.id, "return_reminder"))[0]!.data as { missing: { name: string }[] }).missing.map((one) => one.name), ["Brazil"]);
});

// Answers that are neither true nor false

test("a show with one disc and no disc number is still a related title", async () => {
  const show = async (name: string, discNumber: number | null) => {
    const { slug } = await disc(name);
    await db().update(titles).set({ kind: "show", seriesSlug: name.toLowerCase(), seasonNumber: 1, discNumber, posterKey: "x" }).where(eq(titles.slug, slug));
    return slug;
  };
  const [first] = [await show("Fargo", 1), await show("Chernobyl", null), await show("Lost", 1), await show("Extras", 2)];
  assert.deepEqual((await relatedTitles(first!)).map((one) => one.name).sort(), ["Chernobyl", "Lost"]);
});

// Two people at the same moment

test("two packers say the same copy is missing: one copy is lost, and one other takes its place", async () => {
  const [staff, member, other] = [await person("staff"), await person(), secondDatabase()];
  const heat = await disc("Heat", { copies: 4 });
  const box = await boxFor(member.id, [[heat, await disc("Alien")]], { status: "ready", ordersNeeded: 1 });
  const [line] = box.lines;
  const answers = await Promise.all([db(), other.database, db(), other.database].map((database) => copyMissing(staff, { boxId: box.id, lineId: line!.lineId, code: line!.code }, database)));
  await other.close();
  assert.ok(answers.every((one) => one.ok), JSON.stringify(answers));
  const states = (await db().select({ status: discCopies.status }).from(discCopies).where(eq(discCopies.discId, heat.id))).map((row) => row.status).sort();
  assert.deepEqual(states, ["available", "available", "lost", "reserved"]);
});

test("two boxes miss their copy of the same disc and one copy is left: only one box gets it", async () => {
  const [staff, other] = [await person("staff"), secondDatabase()];
  const heat = await disc("Heat", { copies: 3 });
  const boxes = [];
  for (let i = 0; i < 2; i += 1) boxes.push(await boxFor((await person()).id, [[heat, await disc(`Film ${i}`)]], { status: "ready", ordersNeeded: 1 }));
  await Promise.all(boxes.map((box, i) => copyMissing(staff, { boxId: box.id, lineId: box.lines[0]!.lineId, code: box.lines[0]!.code }, i ? other.database : db())));
  await other.close();
  const held = await db().select({ copyId: rentalOrderLines.copyId }).from(rentalOrderLines).where(eq(rentalOrderLines.discId, heat.id));
  assert.equal(new Set(held.map((row) => row.copyId)).size, 2);
  const states = (await db().select({ status: discCopies.status }).from(discCopies).where(eq(discCopies.discId, heat.id))).map((row) => row.status).sort();
  assert.deepEqual(states, ["lost", "lost", "reserved"]);
});

test("both discs of an order are left out at the same moment: one stays, and a cancel at that moment leaves one clear state", async () => {
  const [staff, member, other] = [await person("staff"), await person(), secondDatabase()];
  const box = await boxFor(member.id, [[await disc("Heat"), await disc("Alien")]], { status: "ready", ordersNeeded: 1 });
  for (const line of box.lines) assert.ok((await copyMissing(staff, { boxId: box.id, lineId: line.lineId, code: line.code })).ok);
  const answers = await Promise.all(box.lines.map((line, i) => shipWithoutDisc(staff, { boxId: box.id, lineId: line.lineId, reason: "Not on the shelf" }, i ? other.database : db())));
  assert.deepEqual(answers.map((one) => one.ok).sort(), [false, true]);
  assert.equal((await mailsOf(member.id, "disc_left_out")).length, 1);
  const left = await db().select({ id: rentalOrderLines.lineId }).from(rentalOrderLines);
  assert.equal(left.length, 1);
  await Promise.all([cancelBeforeShipping(staff, { boxId: box.id, reason: "Nothing left" }), copyMissing(staff, { boxId: box.id, lineId: left[0]!.id, code: box.lines.find((line) => line.lineId === left[0]!.id)!.code }, other.database)]);
  await other.close();
  assert.equal((await readBox(box.id)).status, "cancelled");
  for (const line of box.lines) assert.equal(await copyStatus(line.copyId), "lost");
});

test("the same boxes are marked as delivered twice at once, while one of them is checked in: one day for each, and no error", async () => {
  const [staff, other] = [await person("staff"), secondDatabase()];
  const boxes = [];
  for (let i = 0; i < 5; i += 1) boxes.push(await boxFor((await person()).id, [[await disc(`Film ${i}`), await disc(`Other ${i}`)]], { status: "shipped", shippedAt: new Date("2027-01-28T18:00:00Z"), trackingNumber: tracking() }));
  const ids = boxes.map((box) => box.id);
  const [one, two] = await Promise.all([markManyDelivered(staff, { boxIds: ids }), markManyDelivered(staff, { boxIds: [...ids].reverse() }, other.database), checkInDisc(staff, { code: boxes[2]!.lines[0]!.code, condition: "ok" }, other.database)]);
  await other.close();
  assert.equal(one.done + two.done, 5, JSON.stringify([one, two]));
  assert.equal((await audits("box.delivered")).length, 5);
  assert.deepEqual(await Promise.all(ids.map(async (id) => (await readBox(id)).status)), ["delivered", "delivered", "returning", "delivered", "delivered"]);
});
