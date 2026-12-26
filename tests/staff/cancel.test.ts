// Staff cancel an order or a box before it ships.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, beforeEach, test } from "node:test";
import { eq, sql } from "drizzle-orm";
import { db } from "../../src/db";
import { cartLines, discCopies, discIssues, payments, queueItems, rentalOrders } from "../../src/db/schema";
import { placeOrder, readPlacedOrder } from "../../src/lib/checkout/service";
import { setClockForTests } from "../../src/lib/clock";
import { queuedIds } from "../../src/lib/queue/queue";
import { cancelBeforeShipping } from "../../src/lib/rentals/cancel";
import { acceptSingleOrder, packScan, shipBox } from "../../src/lib/rentals/fulfilment";
import { readRentalState } from "../../src/lib/rentals/state";
import { findBox, listBoxes, readBox as readDetail } from "../../src/lib/staff/boxes";
import { audits, copyStatus, disc, deliveredBox, emptyEverything, finish, mailsOf, migrateTestDatabase, person, readBox, secondDatabase, subscribe, tracking, type TestDisc } from "./fixtures";

const address = { fullName: "Ada Member", company: "", line1: "1 Main St", line2: "", city: "Milwaukee", region: "WI", postalCode: "53202", country: "US", phone: "" };
const month = { currentPeriodStart: new Date("2027-01-20T16:00:00Z"), currentPeriodEnd: new Date("2027-02-20T16:00:00Z"), ordersCountedFrom: new Date("2027-01-20T16:00:00Z") };

before(migrateTestDatabase);
beforeEach(async () => {
  await emptyEverything();
  setClockForTests("2027-02-01T16:00:00Z");
});
after(finish);

async function order(member: { id: string; email: string }, films: TestDisc[], service = "ground", key: string = randomUUID()) {
  await db().delete(cartLines).where(eq(cartLines.memberId, member.id));
  await db().insert(cartLines).values(films.map((film) => ({ memberId: member.id, slug: film.slug, title: film.name, format: film.format })));
  const done = await placeOrder(member, { key, discIds: films.map((film) => film.id), service, shipping: address, billing: null, notes: "", termsAccepted: true });
  assert.ok(done.ok, JSON.stringify(done));
  return done.orderId;
}

/** A member with two orders in one box, and one more title in the queue. */
async function fullBox(service = "ground") {
  const [staff, member] = [await person("staff"), await person()];
  await subscribe(member.id, month);
  const [alien, brazil, casino, dune] = [await disc("Alien"), await disc("Brazil"), await disc("Casino"), await disc("Dune")];
  await db().insert(queueItems).values({ userId: member.id, discId: dune.id, position: 1 });
  const first = await order(member, [alien, brazil], service);
  const second = await order(member, [casino]);
  const box = (await readRentalState(member.id)).live[0]!;
  return { staff, member, films: { alien, brazil, casino, dune }, first, second, boxId: box.id, number: box.number };
}
const codeOf = (film: TestDisc) => film.copies[0]!.code;
const shelf = (film: TestDisc) => copyStatus(film.copies[0]!.id);

test("the whole box: discs on the shelf, titles on top of the queue, both orders of the month free, one line in the log", async () => {
  const { staff, member, films, boxId, number, second } = await fullBox();
  assert.equal((await readRentalState(member.id)).ordersLeft, 0);
  await packScan(staff, { boxId, code: codeOf(films.alien) });
  const mails = (await mailsOf(member.id)).length;
  const done = await cancelBeforeShipping(staff, { boxId, reason: "Moving house" });
  assert.deepEqual(done, { ok: true, message: `Box ${number} is cancelled. Put 3 discs back on the shelf.` });

  for (const film of [films.alien, films.brazil, films.casino]) assert.equal(await shelf(film), "available", film.name);
  assert.deepEqual(await queuedIds(member.id), [films.alien.id, films.brazil.id, films.casino.id, films.dune.id]);
  const state = await readRentalState(member.id);
  assert.deepEqual([state.live.length, state.ordersLeft, state.next.ok && state.next.slot], [0, 2, 1]);
  assert.equal((await readBox(boxId)).status, "cancelled");
  assert.equal((await mailsOf(member.id)).length, mails, "no email");
  assert.deepEqual(await db().select().from(payments), []);
  const [entry, ...more] = await audits("box.cancelled");
  assert.equal(more.length, 0);
  assert.deepEqual([entry!.actorId, entry!.entityId, (entry!.data as { note: string }).note], [staff.id, boxId, "Moving house"]);

  assert.equal(await readPlacedOrder(member.id, second), null, "the page after the order no longer says it is placed");
  assert.deepEqual(await findBox(codeOf(films.alien)), { code: codeOf(films.alien) }, "the disc is in no box");
  assert.deepEqual((await listBoxes("closed", "", 1)).rows.map((row) => row.number), [number], "staff still find the box");
  const again = await cancelBeforeShipping(staff, { boxId, reason: "Again" });
  assert.ok(again.ok && again.repeat);
  assert.equal((await audits("box.cancelled")).length, 1);
});

test("order 1 of a packed box: order 2 becomes order 1 and waits, and a new order joins it", async () => {
  const { staff, member, films, first, second, boxId } = await fullBox();
  for (const film of [films.alien, films.brazil, films.casino]) await packScan(staff, { boxId, code: codeOf(film) });
  assert.equal((await readBox(boxId)).status, "packed");
  const done = await cancelBeforeShipping(staff, { boxId, orderId: first, reason: "Asked by phone" });
  assert.ok(done.ok);
  assert.equal(done.message, "Order 1 is cancelled. Put 2 discs back on the shelf. Take out the other discs too, because the box waits for a second order again.");

  const box = await readBox(boxId);
  assert.deepEqual([box.status, box.readyAt, box.packedAt], ["open", null, null]);
  assert.deepEqual([await shelf(films.alien), await shelf(films.brazil), await shelf(films.casino)], ["available", "available", "reserved"]);
  assert.deepEqual(await queuedIds(member.id), [films.alien.id, films.brazil.id, films.dune.id]);
  const detail = (await readDetail(box.number))!;
  assert.deepEqual(detail.orders.map((one) => [one.id, one.slot]), [[second, 1]]);
  assert.ok(detail.items.every((item) => !item.packed));

  const third = await order(member, [films.alien]);
  const after = (await readRentalState(member.id)).live;
  assert.deepEqual(after.map((one) => [one.id, one.status, one.orders.map((o) => o.id)]), [[boxId, "ready", [second, third]]]);
  const repeat = await cancelBeforeShipping(staff, { boxId, orderId: first, reason: "Again" });
  assert.ok(repeat.ok && repeat.repeat);
  assert.equal((await readBox(boxId)).status, "ready");
});

test("the only order of a box takes the box with it, also when it was set to ship alone", async () => {
  for (const single of [false, true]) {
    await emptyEverything();
    const [staff, member, film] = [await person("staff"), await person(), await disc("Alien")];
    await subscribe(member.id, month);
    const orderId = await order(member, [film]);
    const boxId = (await readRentalState(member.id)).live[0]!.id;
    if (single) assert.ok((await acceptSingleOrder(staff, { boxId, note: "Email" })).ok);
    assert.ok((await cancelBeforeShipping(staff, { boxId, orderId, reason: "Changed their mind" })).ok);
    assert.equal((await readBox(boxId)).status, "cancelled");
    assert.equal((await readRentalState(member.id)).ordersLeft, 2);
  }
});

test("refused: no reason, a shipped box, an order of another box", async () => {
  const { staff, films, first, boxId } = await fullBox();
  assert.deepEqual(await cancelBeforeShipping(staff, { boxId, reason: "  " }), { ok: false, message: "Write down why it is cancelled." });
  assert.equal((await cancelBeforeShipping(staff, { boxId, orderId: randomUUID(), reason: "x" })).ok, false);
  assert.equal((await cancelBeforeShipping(staff, { boxId: "nope", reason: "x" })).ok, false);
  for (const film of [films.alien, films.brazil, films.casino]) await packScan(staff, { boxId, code: codeOf(film) });
  assert.ok((await shipBox(staff, { boxId, tracking: tracking() })).ok);
  for (const orderId of [first, undefined]) assert.match((await cancelBeforeShipping(staff, { boxId, orderId, reason: "x" })).message, /already shipped/);
  assert.equal(await shelf(films.alien), "out");
  assert.deepEqual(await audits("box.cancelled"), []);
});

test("paid Priority Mail: staff are told, no money moves, and the same page can place a new order", async () => {
  const [staff, member, film] = [await person("staff"), await person(), await disc("Alien")];
  await subscribe(member.id, month);
  await order(member, [film], "priority");
  const boxId = (await readRentalState(member.id)).live[0]!.id;
  const paid = await db().select().from(payments);
  assert.equal(paid.length, 1);
  const done = await cancelBeforeShipping(staff, { boxId, reason: "Out of town" });
  assert.match(done.message, /paid \$4\.99 for Priority Mail\. That is not refunded by itself\./);
  assert.deepEqual(await db().select().from(payments), paid);

  const key = randomUUID();
  const free = await order(member, [film], "ground", key);
  await cancelBeforeShipping(staff, { boxId: (await readRentalState(member.id)).live[0]!.id, reason: "Again" });
  assert.notEqual(await order(member, [film], "ground", key), free, "the page is still open and places a new order");
});

test("a page that already paid for a cancelled order says so instead of showing nothing", async () => {
  const [staff, member, film] = [await person("staff"), await person(), await disc("Alien")];
  await subscribe(member.id, month);
  const key = randomUUID();
  await order(member, [film], "priority", key);
  await cancelBeforeShipping(staff, { boxId: (await readRentalState(member.id)).live[0]!.id, reason: "x" });
  await db().insert(cartLines).values({ memberId: member.id, slug: film.slug, title: film.name, format: film.format });
  const again = await placeOrder(member, { key, discIds: [film.id], service: "priority", shipping: address, billing: null, notes: "", termsAccepted: true });
  assert.deepEqual(again, { ok: false, error: "Reload this page and try again." });
  assert.equal((await db().select().from(payments)).length, 1);
});

test("a damaged copy stays off the shelf, and a free replacement waits for the next box", async () => {
  const { staff, member, films, boxId } = await fullBox();
  const [old, spare] = [await disc("Old"), await disc("Spare")];
  await deliveredBox(member.id, [[old]], new Date("2027-01-10T18:00:00Z"));
  const issue = { memberId: member.id, status: "replacing" as const, replacementBoxId: boxId, replacementCopyId: spare.copies[0]!.id };
  const [line] = await db().execute<{ line_id: string }>(sql`select line_id from rental_order_lines where disc_id = ${old.id}`);
  await db().insert(discIssues).values({ ...issue, lineId: line!.line_id, copyId: old.copies[0]!.id });
  await db().update(discCopies).set({ status: "reserved" }).where(eq(discCopies.id, spare.copies[0]!.id));
  await db().update(discCopies).set({ status: "damaged" }).where(eq(discCopies.id, films.alien.copies[0]!.id));
  assert.ok((await cancelBeforeShipping(staff, { boxId, reason: "x" })).ok);
  assert.deepEqual([await shelf(films.alien), await shelf(films.brazil), await shelf(spare)], ["damaged", "available", "available"]);
  const [open] = await db().select().from(discIssues);
  assert.deepEqual([open!.status, open!.replacementBoxId, open!.replacementCopyId], ["open", null, null]);
});

test("at the same moment: cancelling and shipping, two people cancelling, a member's second order", async () => {
  const other = secondDatabase();
  try {
    const { staff, films, boxId } = await fullBox();
    for (const film of [films.alien, films.brazil, films.casino]) await packScan(staff, { boxId, code: codeOf(film) });
    const [cancelled, shipped] = await Promise.all([cancelBeforeShipping(staff, { boxId, reason: "x" }), shipBox(staff, { boxId, tracking: tracking() }, other.database)]);
    assert.notEqual(cancelled.ok, shipped.ok, "one of the two");
    assert.equal(await shelf(films.alien), cancelled.ok ? "available" : "out");

    await emptyEverything();
    const [packer, member, alien, brazil] = [await person("staff"), await person(), await disc("Alien"), await disc("Brazil")];
    await subscribe(member.id, month);
    await order(member, [alien]);
    const id = (await readRentalState(member.id)).live[0]!.id;
    await db().insert(cartLines).values({ memberId: member.id, slug: brazil.slug, title: brazil.name, format: brazil.format });
    const input = { key: randomUUID(), discIds: [brazil.id], service: "ground", shipping: address, billing: null, notes: "", termsAccepted: true };
    const [one, two, placed] = await Promise.all([cancelBeforeShipping(packer, { boxId: id, reason: "a" }), cancelBeforeShipping(packer, { boxId: id, reason: "b" }, other.database), placeOrder(member, input)]);
    assert.ok(one.ok && two.ok && placed.ok);
    assert.equal((await audits("box.cancelled")).length, 1);
    // Every placed order is in a live box, and every cancelled one is in a cancelled box.
    const rows = await db().execute<{ o: string; b: string }>(sql`select o.status as o, b.status as b from rental_orders o join boxes b on b.id = o.box_id`);
    for (const row of rows) assert.equal(row.o === "cancelled", row.b === "cancelled", JSON.stringify(row));
    const live = (await db().select().from(rentalOrders).where(eq(rentalOrders.status, "placed"))).length;
    assert.equal((await db().select().from(discCopies).where(eq(discCopies.status, "reserved"))).length, live);
  } finally {
    await other.close();
  }
});
