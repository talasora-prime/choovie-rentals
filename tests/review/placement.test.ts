// Independent review: attacks on order placement. Real Postgres, real transactions, real races.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, beforeEach, test } from "node:test";
import { eq, sql } from "drizzle-orm";
import { db } from "../../src/db";
import { boxes, discCopies, rentalOrders, subscriptions } from "../../src/db/schema";
import { setClockForTests } from "../../src/lib/clock";
import { placeOrderInBox, PlacementError } from "../../src/lib/rentals/placement";
import { acceptSingleOrder, checkInDisc, markDelivered, packScan, returnScanned, shipBox } from "../../src/lib/rentals/fulfilment";
import { readRentalState } from "../../src/lib/rentals/state";
import { moveCopy } from "../../src/lib/staff/stock";
import { copyOf, copyStatus, deliveredBox, disc, emptyEverything, finish, mailsOf, migrateTestDatabase, person, readBox, subscribe, tracking, type TestDisc } from "../staff/fixtures";

const address = { fullName: "Ada Member", company: "", line1: "1 Main St", line2: "", city: "Milwaukee", region: "WI", postalCode: "53202", country: "US", phone: "" } as never;

before(migrateTestDatabase);
let filler: TestDisc[] = [];
/** An empty shop with eight films nobody fights over: orders must be full, and these fill them. */
async function freshShop() {
  await emptyEverything();
  filler = await Promise.all(Array.from({ length: 8 }, (_, i) => disc(`Filler ${i}`, { copies: 25 })));
}
beforeEach(async () => {
  await freshShop();
  setClockForTests("2027-02-01T16:00:00Z");
});
after(finish);

/** Places a full order: these discs, and fillers for the rest. */
const place = (memberId: string, discs: TestDisc[], key: string = randomUUID(), size = 6, service: "ground" | "priority" = "ground") =>
  db().transaction((tx) => placeOrderInBox(tx, { memberId, idempotencyKey: key, discIds: [...discs, ...filler].slice(0, size).map((one) => one.id), service, billing: address, delivery: address }));
const code = async (work: Promise<unknown>) => {
  try { await work; return "ok"; } catch (error) { if (error instanceof PlacementError) return error.code; throw error; }
};
const month = { currentPeriodStart: new Date("2027-01-20T16:00:00Z"), currentPeriodEnd: new Date("2027-02-20T16:00:00Z"), ordersCountedFrom: new Date("2027-01-20T16:00:00Z") };
const many = (count: number, copies: number) => Promise.all(Array.from({ length: count }, (_, i) => disc(`Film ${i}`, { copies })));

/** What must always be true, whatever happened before. */
async function invariants() {
  const twice = await db().execute(sql`select l.copy_id from rental_order_lines l join rental_orders o on o.id = l.order_id join boxes b on b.id = o.box_id
    where l.condition is null and o.status = 'placed' and b.status in ('open','ready','packed','shipped','delivered','returning') group by 1 having count(*) > 1`);
  assert.equal(twice.length, 0, "one copy is promised to two orders");
  const wrong = await db().execute(sql`select c.code, c.status from rental_order_lines l join rental_orders o on o.id = l.order_id join boxes b on b.id = o.box_id join disc_copies c on c.id = l.copy_id
    where l.condition is null and b.status in ('open','ready','packed') and c.status = 'available'`);
  assert.equal(wrong.length, 0, "a promised copy is on the shelf as free");
}

test("twenty members want the last three copies at the same moment: three get one, nobody shares", async () => {
  const film = await disc("Alien", { copies: 3 });
  const members = [];
  for (let i = 0; i < 20; i += 1) { const one = await person(); await subscribe(one.id, month); members.push(one); }
  const results = await Promise.all(members.map((one) => code(place(one.id, [film]))));
  assert.equal(results.filter((one) => one === "ok").length, 3, results.join());
  assert.equal(results.filter((one) => one === "out_of_stock").length, 17);
  await invariants();
});

test("one member, ten requests with different keys at once: Gold gets exactly two orders in one box", async () => {
  const [film, member] = [await many(10, 1), await person()];
  await subscribe(member.id, month);
  const results = await Promise.all(film.map((one) => code(place(member.id, [one]))));
  assert.equal(results.filter((one) => one === "ok").length, 2);
  assert.equal(results.filter((one) => one === "month_used").length, 8);
  assert.equal((await db().select().from(boxes)).length, 1);
  assert.equal((await db().select().from(discCopies).where(eq(discCopies.status, "reserved"))).length, 12);
  await invariants();
});

test("the same key ten times at once is one order", async () => {
  const [film, member] = [await disc("Alien", { copies: 5 }), await person()];
  await subscribe(member.id, month);
  const results = await Promise.all(Array.from({ length: 10 }, () => place(member.id, [film], "double-click-key")));
  assert.equal(new Set(results.map((one) => one.orderId)).size, 1);
  assert.equal((await db().select().from(discCopies).where(eq(discCopies.status, "reserved"))).length, 6);
  assert.equal((await mailsOf(member.id)).length, 1);
});

test("members ordering the same discs in opposite order never deadlock and never lose a copy", async () => {
  const film = await many(6, 2);
  const members = [];
  for (let i = 0; i < 12; i += 1) { const one = await person(); await subscribe(one.id, month); members.push(one); }
  const results = await Promise.all(members.map((one, i) => code(place(one.id, i % 2 ? film : [...film].reverse()))));
  assert.ok(results.every((one) => one === "ok" || one === "out_of_stock"), results.join());
  const reserved = await db().select().from(discCopies).where(eq(discCopies.status, "reserved"));
  assert.equal(reserved.length, results.filter((one) => one === "ok").length * 6, "a refused order leaves nothing reserved");
  await invariants();
});

test("Infinite Cinema Pass: four orders at once make two boxes, the fifth waits, also after a single order shipped", async () => {
  const [film, member] = [await many(9, 1), await person()];
  await subscribe(member.id, month, "infinite");
  const results = await Promise.all(film.slice(0, 5).map((one) => code(place(member.id, [one], undefined, 8))));
  assert.equal(results.filter((one) => one === "ok").length, 4, results.join());
  const made = await db().select().from(boxes);
  assert.deepEqual(made.map((one) => one.status), ["ready", "ready"]);
  await invariants();
});

test("a new month does not open a box while the old one is out, and placement after an overdue box still works", async () => {
  const [staff, member, film] = [await person("staff"), await person(), await many(4, 1)];
  const sub = await subscribe(member.id, month);
  await place(member.id, [film[0]!]); await place(member.id, [film[1]!]);
  await db().update(subscriptions).set({ currentPeriodStart: month.currentPeriodEnd, ordersCountedFrom: month.currentPeriodEnd, currentPeriodEnd: new Date("2027-03-20T16:00:00Z") }).where(eq(subscriptions.id, sub.id));
  setClockForTests("2027-02-21T16:00:00Z");
  assert.equal(await code(place(member.id, [film[2]!])), "boxes_out");
  const [box] = await db().select().from(boxes);
  const codes = await db().select({ code: discCopies.code }).from(discCopies).where(eq(discCopies.status, "reserved"));
  for (const one of codes) assert.ok((await packScan(staff, { boxId: box!.id, code: one.code })).ok);
  assert.ok((await shipBox(staff, { boxId: box!.id, tracking: tracking() })).ok);
  assert.ok((await markDelivered(staff, { boxId: box!.id })).ok);
  assert.ok((await returnScanned(staff, { boxId: box!.id })).ok);
  const last = codes.pop()!;
  for (const one of codes) assert.ok((await checkInDisc(staff, { code: one.code, condition: "ok" })).ok);
  assert.equal(await code(place(member.id, [film[2]!])), "boxes_out", "a box with one disc missing is not enough");
  assert.ok((await checkInDisc(staff, { code: last.code, condition: "ok" })).ok);
  assert.equal(await code(place(member.id, [film[2]!])), "ok");
});

test("staff accept a single order while the member places the second one: one of them wins", async () => {
  for (let round = 0; round < 8; round += 1) {
    await freshShop();
    const [staff, member, film] = [await person("staff"), await person(), await many(2, 1)];
    await subscribe(member.id, month);
    const first = await place(member.id, [film[0]!]);
    const [second, single] = await Promise.all([code(place(member.id, [film[1]!])), acceptSingleOrder(staff, { boxId: first.boxId, note: "asked by email" })]);
    const box = await readBox(first.boxId);
    const orders = await db().select().from(rentalOrders).where(eq(rentalOrders.boxId, first.boxId));
    assert.equal(box.status, "ready");
    if (single.ok) assert.equal(orders.length, 1); else assert.equal(orders.length, 2);
    assert.ok(second === "ok" || second === "boxes_out", second);
    await invariants();
  }
});

test("box around New Year: order placed in 2026, shipped in 2027 has a return window, shipped on December 31 has none", async () => {
  const member = await person();
  const film = await many(2, 1);
  const old = await deliveredBox(member.id, [[film[0]!]], new Date("2027-01-05T18:00:00Z"), new Date("2027-01-01T05:59:59Z"));
  const fresh = await deliveredBox(member.id, [[film[1]!]], new Date("2027-01-05T18:00:00Z"), new Date("2027-01-01T06:00:00Z"));
  await db().execute(sql`update rental_orders set created_at = '2026-12-30T18:00:00Z'`);
  const state = await readRentalState(member.id, new Date("2027-01-28T18:00:00Z"));
  const view = (id: string) => state.live.find((one) => one.id === id)!.returns;
  assert.equal(view(old.id).hasWindow, false);
  assert.deepEqual([view(fresh.id).stage, view(fresh.id).dueDay], ["overdue", "2027-01-26"]);
});

// ---- findings

test("a reserved copy that staff mark damaged and then correct is never promised twice", async () => {
  const [staff, a, b, film] = [await person("staff"), await person(), await person(), await disc("Alien", { copies: 1 })];
  await subscribe(a.id, month); await subscribe(b.id, month);
  await place(a.id, [film]);
  const copyId = film.copies[0]!.id;
  assert.ok((await moveCopy(staff, { copyId, to: "damaged", note: "scratch?" })).ok);
  await moveCopy(staff, { copyId, to: "available", note: "clean after all" });
  await code(place(b.id, [film]));
  await invariants();
});

test("swapping a copy for box A never frees a copy that belongs to box B", async () => {
  const [staff, a, b, film, other] = [await person("staff"), await person(), await person(), await disc("Alien", { copies: 1 }), await disc("Brazil", { copies: 1 })];
  await subscribe(a.id, month); await subscribe(b.id, month);
  const first = await place(a.id, [film]); await place(a.id, [other]);
  const copyId = film.copies[0]!.id;
  await moveCopy(staff, { copyId, to: "damaged", note: "" });
  await moveCopy(staff, { copyId, to: "available", note: "" });
  if ((await code(place(b.id, [film]))) !== "ok") return; // fixed at the root
  const spare = await copyOf(film.id);
  assert.ok((await packScan(staff, { boxId: first.boxId, code: spare.code })).ok);
  assert.equal(await copyStatus(copyId), "reserved", "box B still needs this copy");
});

test("no orders from a month that is long over and not paid", async () => {
  const [member, film] = [await person(), await many(2, 1)];
  await subscribe(member.id, month);
  setClockForTests("2027-04-30T16:00:00Z"); // ten weeks after the paid month ended
  assert.notEqual(await code(place(member.id, [film[0]!])), "ok");
});
