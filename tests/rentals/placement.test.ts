import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, beforeEach, test } from "node:test";
import { eq, inArray } from "drizzle-orm";
import { db } from "../../src/db";
import { boxes, discCopies, rentalOrderLines, rentalOrders } from "../../src/db/schema";
import { cancelPlan, pausePlan, payUnpaidMonth, resumePlan, startPlan } from "../../src/lib/account/subscription";
import { addToCart, readCart } from "../../src/lib/cart/service";
import { setClockForTests } from "../../src/lib/clock";
import { chargeMember, setStripeCharger } from "../../src/lib/payments";
import { readUnpaidMonth } from "../../src/lib/account/renewal";
import { addToQueue, queuedIds } from "../../src/lib/queue/queue";
import { placeOrderInBox, PlacementError, type OrderRequest } from "../../src/lib/rentals/placement";
import { readRentalState } from "../../src/lib/rentals/state";
import { finishDatabase, migrateLoginDatabase } from "../auth/db";
import { useFakeCards, usePreviewGateway } from "../support/fake-cards";
import { addDisc, addDiscs, addMember, ADDRESS, emptyShop, mailsOf, plansOf, fullOrder } from "../support/shop";

before(() => migrateLoginDatabase());
beforeEach(async () => {
  usePreviewGateway();
  setClockForTests("2027-01-14T18:00:00Z");
  await emptyShop();
});
after(async () => {
  setClockForTests(null);
  await finishDatabase();
});

const address = { ...ADDRESS, email: "ada@example.com", country: "US" };
const place = (memberId: string, discIds: string[], more: Partial<OrderRequest> = {}) =>
  db().transaction((tx) => placeOrderInBox(tx, { memberId, discIds, idempotencyKey: randomUUID(), service: "ground", billing: address, delivery: address, ...more }));
const refused = (code: string) => (error: unknown) => error instanceof PlacementError && error.code === code;

async function subscriber(name = "ada", plan = "cinematic-gold") {
  const id = await addMember(name);
  assert.ok((await startPlan(id, plan, null)).ok);
  return id;
}
const copiesOf = (ids: string[]) => db().select().from(discCopies).where(inArray(discCopies.discId, ids));

test("order 1 opens a box that waits, order 2 joins it and the box is ready", async () => {
  const ada = await subscriber();
  const discs = await addDiscs(12);
  for (const id of discs) await addToQueue(ada, id);
  const one = await place(ada, discs.slice(0, 6));
  assert.deepEqual([one.slot, one.boxReady, one.shippingCents], [1, false, 0]);
  const waiting = await readRentalState(ada);
  assert.ok(waiting.next.ok && waiting.next.slot === 2);
  assert.deepEqual(await queuedIds(ada), discs.slice(6), "ordered discs leave the queue");
  const two = await place(ada, discs.slice(6));
  assert.deepEqual([two.slot, two.boxReady, two.boxId], [2, true, one.boxId]);
  const [box] = await db().select().from(boxes);
  assert.equal(box!.status, "ready");
  assert.ok(box!.readyAt);
  assert.deepEqual((await copiesOf(discs)).map((copy) => copy.status), Array(12).fill("reserved"));
  assert.deepEqual(await mailsOf(ada), ["subscription_started", "order_waiting", "order_preparing"]);
  await assert.rejects(async () => place(ada, await fullOrder()), refused("month_used"));
});

test("an order is full: six discs on Cinematic Gold, eight on The Masterpiece Collection", async () => {
  const ada = await subscriber();
  const discs = await addDiscs(10);
  await assert.rejects(() => place(ada, []), refused("no_discs"));
  await assert.rejects(() => place(ada, discs.slice(0, 7)), refused("too_many_discs"));
  await assert.rejects(() => place(ada, [discs[0]!, discs[0]!]), refused("same_disc_twice"));
  await assert.rejects(() => place(ada, discs.slice(0, 4)), (error: PlacementError) => refused("order_not_full")(error) && error.message === "Order 1 needs 6 discs. Add 2 more.");
  const bey = await subscriber("bey", "masterpiece");
  await assert.rejects(() => place(bey, discs.slice(0, 6)), refused("order_not_full"));
  assert.ok(await place(bey, discs.slice(2)));
  assert.ok(await place(ada, await fullOrder(discs.slice(0, 2))));
});

test("the last copy goes to one of two members who ask at the same moment", async () => {
  const members = [await subscriber("ada"), await subscriber("bey")];
  const last = await addDisc({ name: "Made", copies: 1 });
  const order = await fullOrder([last]);
  const results = await Promise.allSettled(members.map((id) => place(id, order)));
  const lost = results.find((result) => result.status === "rejected");
  assert.equal(results.filter((result) => result.status === "fulfilled").length, 1);
  assert.ok(refused("out_of_stock")(lost?.reason));
  assert.match(String(lost?.reason.message), /Made on 4K/);
  assert.equal((await db().select().from(rentalOrders)).length, 1);
  assert.equal((await db().select().from(boxes)).length, 1, "the member who lost has no empty box");
});

test("one disc out of stock stops the whole order and names it", async () => {
  const ada = await subscriber();
  const [ready, out] = [await addDisc(), await addDisc({ name: "Heat", copies: 0 })];
  const order = await fullOrder([ready, out]);
  await assert.rejects(() => place(ada, order), (error: PlacementError) => refused("out_of_stock")(error) && error.discIds.join() === out && /Heat/.test(error.message));
  assert.equal((await copiesOf([ready]))[0]!.status, "available");
});

test("two orders for slot 2 at the same moment: one gets it", async () => {
  const ada = await subscriber();
  const [one, two, three] = [await fullOrder(), await fullOrder(), await fullOrder()];
  await place(ada, one);
  const results = await Promise.allSettled([place(ada, two), place(ada, three)]);
  assert.equal(results.filter((result) => result.status === "fulfilled").length, 1);
  assert.ok(refused("month_used")(results.find((result) => result.status === "rejected")?.reason));
  assert.deepEqual((await db().select().from(rentalOrders)).map((order) => order.slot).sort(), [1, 2]);
});

test("a double click places one order, and the key can't be used for other discs", async () => {
  const ada = await subscriber();
  const [one, two] = [await fullOrder(), await fullOrder()];
  const idempotencyKey = randomUUID();
  const results = await Promise.all([1, 2, 3].map(() => place(ada, one, { idempotencyKey })));
  assert.equal(new Set(results.map((result) => result.orderId)).size, 1);
  assert.equal(results.filter((result) => !result.replayed).length, 1);
  assert.equal((await db().select().from(rentalOrderLines)).length, 6);
  await assert.rejects(() => place(ada, two, { idempotencyKey }), refused("different_order"));
});

test("Priority Mail costs $4.99 once per box, whichever order asks", async () => {
  const orders = [await addDiscs(6, { copies: 9 }), await addDiscs(6, { copies: 9 })];
  const cents = async (name: string, services: ("ground" | "priority")[]) => {
    const member = await subscriber(name);
    const result = [];
    for (const [i, service] of services.entries()) result.push((await place(member, orders[i]!, { service })).shippingCents);
    const [box] = await db().select().from(boxes).where(eq(boxes.memberId, member));
    return [...result, box!.service];
  };
  assert.deepEqual(await cents("a", ["priority", "priority"]), [499, 0, "priority"]);
  assert.deepEqual(await cents("b", ["ground", "priority"]), [0, 499, "priority"]);
  assert.deepEqual(await cents("c", ["priority", "ground"]), [499, 0, "priority"]);
  assert.deepEqual(await cents("d", ["ground", "ground"]), [0, 0, "ground"]);
});

test("Infinite Cinema Pass fills two boxes at once", async () => {
  const ada = await subscriber("ada", "infinite");
  const placed = [];
  for (let i = 0; i < 4; i += 1) placed.push(await place(ada, await fullOrder([], 8)));
  assert.deepEqual(placed.map((order) => order.slot), [1, 2, 1, 2]);
  assert.equal(new Set(placed.map((order) => order.boxId)).size, 2);
  await assert.rejects(() => place(ada, []), refused("month_used"));
});

test("no plan, a paused plan and an ended plan can't order", async () => {
  const order = await fullOrder();
  await assert.rejects(async () => place(await addMember("none"), order), refused("no_plan"));
  const ada = await subscriber();
  await pausePlan(ada);
  await assert.rejects(() => place(ada, order), refused("plan_paused"));
  const bey = await subscriber("bey");
  await cancelPlan(bey);
  setClockForTests("2027-02-14T18:00:01Z");
  await assert.rejects(() => place(bey, order), refused("no_plan"));
});

test("an unpaid month stops new orders until it is paid, and is paid once", async () => {
  const cards = useFakeCards();
  const ada = await subscriber();
  const order = await fullOrder();
  setClockForTests("2027-02-15T12:00:00Z");
  assert.equal(await readUnpaidMonth(ada), null, "the job has not tried yet");
  const [plan] = await plansOf(ada);
  cards.mood = "declined";
  await chargeMember({ memberId: ada, purpose: "subscription", amountCents: 4999, description: "Cinematic Gold, monthly plan", idempotencyKey: `renewal:${plan!.id}:${plan!.currentPeriodEnd!.toISOString()}:2027-02-15` });
  assert.equal((await readUnpaidMonth(ada))!.amountCents, 4999);
  await assert.rejects(() => place(ada, order), refused("payment_due"));
  assert.equal((await payUnpaidMonth(ada)).ok, false);
  cards.mood = "ok";
  const results = await Promise.all([payUnpaidMonth(ada), payUnpaidMonth(ada)]);
  assert.ok(results.every((result) => result.ok));
  assert.deepEqual(cards.taken, [4999, 4999]);
  assert.equal((await plansOf(ada))[0]!.currentPeriodEnd!.toISOString(), "2027-03-14T18:00:00.000Z");
  assert.equal((await place(ada, order)).slot, 1);
  setStripeCharger(null);
});

test("a month nobody renewed stops orders too, and starts on the day it is paid", async () => {
  const ada = await subscriber();
  const order = await fullOrder();
  setClockForTests("2027-02-16T12:00:00Z");
  assert.equal(await readUnpaidMonth(ada), null, "the job has two days");
  setClockForTests("2027-04-30T12:00:00Z");
  await assert.rejects(() => place(ada, order), refused("payment_due"));
  assert.ok((await resumePlan(ada, 12099)).ok, "resume pays, it does not just say yes");
  const [plan] = await plansOf(ada);
  assert.equal(plan!.currentPeriodEnd!.toISOString(), "2027-05-30T12:00:00.000Z");
  assert.ok(await place(ada, order));
});

test("a disc that is not out yet or left the catalog can't be ordered", async () => {
  const ada = await subscriber();
  const soon = await addDisc({ name: "Soon", comingSoon: true, releaseDate: new Date("2027-03-03T00:00:00Z") });
  const hidden = await addDisc({ name: "Hidden", hidden: true });
  for (const id of [soon, hidden, randomUUID()]) await assert.rejects(async () => place(ada, await fullOrder([id])), refused("not_available"));
});

test("placing an order empties the cart of its discs and leaves the rest", async () => {
  const ada = await subscriber();
  const [one, two] = await addDiscs(2);
  await addToCart(ada, one!);
  await addToCart(ada, two!);
  await place(ada, await fullOrder([one!]));
  assert.deepEqual((await readCart(ada)).map((disc) => disc.discId), [two]);
});
