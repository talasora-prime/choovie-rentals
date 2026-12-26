import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, beforeEach, test } from "node:test";
import { db } from "../../src/db";
import { boxes, discCopies, rentalOrders } from "../../src/db/schema";
import { DELETE, GET, POST } from "../../src/app/api/cart/route";
import { listAddresses, parseAddress } from "../../src/lib/account/addresses";
import { askForSingleOrder, listDiscIssues, reportDamagedDisc } from "../../src/lib/account/box-requests";
import { setSessionMemberForTests } from "../../src/lib/account/member";
import { listPayments } from "../../src/lib/account/records";
import { startPlan } from "../../src/lib/account/subscription";
import { addToCart, CartError, fillFromQueue, moveBackToQueue, readCart, startOrder } from "../../src/lib/cart/service";
import { placeOrder, readPlacedOrder, type CheckoutInput } from "../../src/lib/checkout/service";
import { addToQueue, queuedIds } from "../../src/lib/queue/queue";
import { readRentalState } from "../../src/lib/rentals/state";
import { listCards } from "../../src/lib/payments/cards";
import { finishOpenPayments } from "../../src/lib/payments/open";
import { discsOnShelf } from "../../src/lib/queue/suggest";
import { finishDatabase, migrateLoginDatabase } from "../auth/db";
import { useFakeCards, usePreviewGateway } from "../support/fake-cards";
import { addDisc, addDiscs, addMember, ADDRESS, emptyShop, fromPage, paymentsOf, fullOrder } from "../support/shop";

before(() => migrateLoginDatabase());
beforeEach(async () => {
  usePreviewGateway();
  setSessionMemberForTests(undefined);
  await emptyShop();
});
after(finishDatabase);

const member = (id: string) => ({ id, email: "ada@example.com" });
const input = (discIds: string[], more: Partial<CheckoutInput> = {}): CheckoutInput => ({ key: randomUUID(), discIds, service: "ground", shownCents: 499, shipping: ADDRESS, billing: null, notes: "", termsAccepted: true, ...more });

async function subscriber(name = "ada", plan = "cinematic-gold") {
  const id = await addMember(name);
  assert.ok((await startPlan(id, plan, null)).ok);
  return id;
}

/** A full order in the cart, starting with these discs. */
async function fillCart(memberId: string, ids: string[] = []) {
  const order = await fullOrder(ids);
  for (const id of order) await addToCart(memberId, id);
  return order;
}

test("the whole journey: queue, order 1, wait, order 2, one box ready", async () => {
  const ada = await subscriber();
  const discs = await addDiscs(14);
  for (const id of discs) await addToQueue(ada, id);

  await startOrder(ada, discs.slice(0, 6));
  assert.deepEqual((await readCart(ada)).map((disc) => disc.discId), discs.slice(0, 6));
  const one = await placeOrder(member(ada), input(discs.slice(0, 6), { notes: " Ring twice " }));
  assert.ok(one.ok);
  const first = await readPlacedOrder(ada, one.orderId);
  assert.deepEqual([first!.slot, first!.box.status, first!.delivery.city, first!.shippingCents], [1, "open", "Milwaukee", 0]);
  assert.equal(await readPlacedOrder(await addMember("eve"), one.orderId), null, "nobody else sees it");

  assert.equal(await fillFromQueue(ada), 6);
  const two = await placeOrder(member(ada), input(discs.slice(6, 12)));
  assert.ok(two.ok);
  assert.equal((await readPlacedOrder(ada, two.orderId))!.box.status, "ready");
  assert.deepEqual(await queuedIds(ada), discs.slice(12));
  assert.deepEqual((await readRentalState(ada)).live[0]!.orders.map((order) => order.discs.length), [6, 6]);
  assert.deepEqual((await listAddresses(ada)).map((address) => [address.kind, address.city]), [["billing", "Milwaukee"], ["shipping", "Milwaukee"]]);
  const [saved] = await db().select().from(rentalOrders);
  assert.equal(saved!.totalCents, 0);
  assert.equal((saved!.billing as { orderNotes?: string }).orderNotes, "Ring twice");
});

test("every wrong field gets its own message and nothing is ordered", async () => {
  const ada = await subscriber();
  const [disc] = await addDiscs(1);
  await addToCart(ada, disc!);
  const result = await placeOrder(member(ada), input([disc!], { shipping: { ...ADDRESS, line1: " ", region: "Bavaria", postalCode: "123" }, billing: { ...ADDRESS, city: "" }, termsAccepted: false, notes: "x".repeat(501) }));
  assert.ok(!result.ok && result.errors);
  assert.deepEqual(Object.keys(result.errors.shipping!).sort(), ["line1", "postalCode", "region"]);
  assert.deepEqual(Object.keys(result.errors.billing!), ["city"]);
  assert.ok(result.errors.terms && result.errors.notes);
  assert.equal((await db().select().from(rentalOrders)).length, 0);
  assert.equal((await readCart(ada)).length, 1);
  for (const strange of [null, "x", 5, [], { kind: "shipping", fullName: {} }]) assert.equal(parseAddress(strange).ok, false);
});

test("a double click on Place order makes one order", async () => {
  const ada = await subscriber();
  const same = input(await fillCart(ada));
  const results = [...(await Promise.all([placeOrder(member(ada), same), placeOrder(member(ada), same)])), await placeOrder(member(ada), same)];
  assert.equal(new Set(results.map((result) => (result.ok ? result.orderId : "refused"))).size, 1);
  assert.equal((await db().select().from(rentalOrders)).length, 1);
});

test("a cart that changed in another tab is not ordered blindly", async () => {
  const ada = await subscriber();
  const order = await fillCart(ada);
  const seen = input(order);
  await moveBackToQueue(ada, order[0]!);
  const result = await placeOrder(member(ada), seen);
  assert.ok(!result.ok && result.code === "cart_changed");
  const invented = await placeOrder(member(ada), input([...order.slice(1), await addDisc()]));
  assert.ok(!invented.ok && invented.code === "cart_changed");
});

test("Priority Mail is charged once per box, and a declined card places nothing", async () => {
  const cards = useFakeCards();
  const ada = await subscriber();
  const first = input(await fillCart(ada), { service: "priority" });
  cards.mood = "declined";
  const declined = await placeOrder(member(ada), first);
  assert.ok(!declined.ok && declined.code === "declined");
  assert.equal((await db().select().from(rentalOrders)).length, 0);
  assert.equal((await db().select().from(boxes)).length, 0);
  assert.ok((await db().select().from(discCopies)).every((copy) => copy.status === "available"));
  assert.equal((await readCart(ada)).length, 6);

  cards.mood = "ok";
  const results = await Promise.all([placeOrder(member(ada), first), placeOrder(member(ada), first)]);
  assert.ok(results.every((result) => result.ok));
  assert.ok((await placeOrder(member(ada), input(await fillCart(ada), { service: "priority" }))).ok);
  assert.deepEqual(cards.taken, [4999, 499]);
  assert.deepEqual((await listPayments(ada)).map((payment) => payment.amountCents).sort(), [499, 4999]);
});

test("Priority Mail with a typed card: paid and kept in one step, and a wrong token places nothing", async () => {
  const cards = useFakeCards();
  const ada = await addMember();
  await startPlan(ada, "cinematic-gold", null);
  const discs = await fullOrder();
  await startOrder(ada, discs);
  const order = input(discs, { service: "priority" });
  const refused = await placeOrder(member(ada), { ...order, cardToken: "pm_1" });
  assert.ok(!refused.ok && refused.code === "declined");
  cards.mood = "confirm";
  const asked = await placeOrder(member(ada), { ...order, cardToken: "ctoken_1" });
  assert.ok(!asked.ok && asked.clientSecret);
  assert.equal((await listCards(ada)).length, 0);
  cards.confirm((await paymentsOf(ada)).find((payment) => payment.purpose === "shipping")!.reference!);
  assert.ok((await placeOrder(member(ada), order)).ok);
  assert.deepEqual((await listCards(ada)).map((card) => card.last4), ["3155"]);
  assert.deepEqual(cards.taken, [4999, 499]);
});

test("Priority Mail with a bank that asks: the order comes after the yes", async () => {
  const cards = useFakeCards();
  const ada = await subscriber();
  const order = input(await fillCart(ada), { service: "priority" });
  cards.mood = "confirm";
  const asked = await placeOrder(member(ada), order);
  assert.ok(!asked.ok && asked.code === "confirm" && asked.clientSecret);
  cards.confirm((await paymentsOf(ada)).find((payment) => payment.purpose === "shipping")!.reference!);
  assert.ok((await placeOrder(member(ada), order)).ok);
  assert.deepEqual(cards.taken, [4999, 499]);
});

test("the cart holds one order and never loses a disc", async () => {
  const ada = await subscriber();
  const discs = await addDiscs(8);
  const out = await addDisc({ copies: 0 });
  for (const id of discs.slice(0, 6)) await addToCart(ada, id);
  assert.equal((await addToCart(ada, discs[0]!)).added, false);
  await assert.rejects(() => addToCart(ada, discs[6]!), (error: CartError) => error.code === "order_full");
  await moveBackToQueue(ada, discs[0]!);
  assert.deepEqual(await queuedIds(ada), [discs[0]]);
  await assert.rejects(() => addToCart(ada, out), (error: CartError) => error.code === "not_ready");
  await addToQueue(ada, out);
  await addToQueue(ada, discs[7]!);
  await startOrder(ada, [discs[0]!, out]);
  assert.deepEqual((await readCart(ada)).map((disc) => disc.discId), [discs[0]], "a disc that is out stays in the queue");
  assert.equal(new Set([...(await queuedIds(ada)), discs[0]]).size, 8, "discs that left the order are in the queue");
});

test("the cart route takes only our own pages and the signed-in member", async () => {
  const [ada, bey] = [await subscriber("ada"), await subscriber("bey")];
  const [disc] = await addDiscs(1);
  setSessionMemberForTests(null);
  assert.equal((await POST(fromPage("/api/cart", "POST", { discId: disc }))).status, 401);
  assert.deepEqual(await (await GET()).json(), { count: 0 });
  setSessionMemberForTests(ada);
  assert.equal((await POST(fromPage("/api/cart", "POST", { discId: disc }, { origin: "https://evil.example" }))).status, 403);
  assert.deepEqual(await (await POST(fromPage("/api/cart", "POST", { discId: disc, memberId: bey, priceCents: 1 }))).json(), { added: true, count: 1 });
  assert.equal((await readCart(bey)).length, 0);
  assert.equal((await POST(fromPage("/api/cart", "POST", { slug: "nope", format: "4K UHD" }))).status, 404);
  assert.equal((await POST(fromPage("/api/cart", "POST", { slug: "no\u0000pe", format: "4K UHD" }))).status, 404);
  setSessionMemberForTests(bey);
  await DELETE(fromPage("/api/cart", "DELETE", { discId: disc }));
  assert.equal((await readCart(ada)).length, 1);
});

test("a member asks for their own box and discs only", async () => {
  const [ada, bey] = [await subscriber("ada"), await subscriber("bey")];
  await placeOrder(member(ada), input(await fillCart(ada)));
  const box = (await readRentalState(ada)).live[0]!;
  const line = box.orders[0]!.discs[0]!.lineId;
  assert.equal((await askForSingleOrder(bey, box.id)).ok, false);
  assert.ok((await askForSingleOrder(ada, box.id)).ok);
  assert.ok((await askForSingleOrder(ada, box.id)).ok);
  assert.ok((await readRentalState(ada)).live[0]!.singleRequestedAt);
  assert.equal((await reportDamagedDisc(ada, line, "Scratched")).ok, false, "the box has not left yet");
  await db().update(boxes).set({ status: "delivered", shippedAt: new Date(), deliveredAt: new Date(), trackingNumber: "9400" });
  assert.equal((await reportDamagedDisc(bey, line, "Scratched")).ok, false);
  assert.ok((await reportDamagedDisc(ada, line, "Scratched")).ok);
  assert.ok((await reportDamagedDisc(ada, line, "Again")).ok);
  assert.deepEqual((await listDiscIssues(ada)).map((issue) => issue.note), ["Scratched"]);
  assert.equal((await askForSingleOrder(ada, box.id)).ok, false, "too late");
});

test("a refund after the page was left open: the same page takes a new Priority Mail payment, never the refunded one", async () => {
  const cards = useFakeCards();
  const [ada, bey] = [await subscriber("ada"), await subscriber("bey")];
  const last = await addDisc({ name: "Alien", copies: 1 });
  const order = input(await fillCart(ada, [last]), { service: "priority" });
  cards.mood = "confirm";
  await placeOrder(member(ada), order);
  cards.mood = "ok";
  assert.ok((await placeOrder(member(bey), input(await fillCart(bey, [last])))).ok);
  cards.confirm((await paymentsOf(ada)).find((payment) => payment.purpose === "shipping")!.reference!);
  assert.equal((await placeOrder(member(ada), order)).ok, false, "the last copy is gone");
  assert.equal((await finishOpenPayments(new Date(Date.now() + 2 * 3_600_000))).refunded, 1);
  await db().update(discCopies).set({ status: "available" });
  assert.ok((await placeOrder(member(ada), order)).ok);
  assert.deepEqual(cards.taken, [4999, 4999, 499]);
});

test("a member can always complete an order: discs in stock that they haven't picked, one for each title", async () => {
  const ada = await subscriber();
  const [queued, picked] = await addDiscs(2);
  await addToQueue(ada, queued!);
  await addToCart(ada, picked!);
  await addDisc({ name: "Out", copies: 0 });
  await addDisc({ name: "Hidden", hidden: true });
  await addDisc({ name: "Soon", comingSoon: true });
  const [low, high] = [await addDisc({ name: "Low", popularity: 1 }), await addDisc({ name: "High", popularity: 9 })];
  assert.deepEqual((await discsOnShelf(ada)).map((disc) => disc.discId), [high, low]);
  assert.deepEqual((await discsOnShelf(ada, 1)).map((disc) => disc.discId), [high]);
});
