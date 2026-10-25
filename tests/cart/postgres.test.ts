import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { eq } from "drizzle-orm";
import { db } from "../../src/db";
import { rentalOrderLines, users } from "../../src/db/schema";
import { listMemberOrders } from "../../src/lib/account/orders";
import { addCartLine, addCartLineResult, getCart } from "../../src/lib/cart/service";
import { PostgresRentalStore } from "../../src/lib/cart/postgres-store";
import { setRentalStoreForTests } from "../../src/lib/cart/store";
import { placeOrder } from "../../src/lib/checkout/service";
import { emptyAccountTables, finishDatabase, migrateLoginDatabase } from "../auth/db";

const billing = {
  fullName: "Ada Lovelace",
  email: "ada@example.com",
  line1: "1 Analytical Engine",
  line2: "",
  city: "Milwaukee",
  region: "WI",
  postalCode: "53202",
  country: "United States",
  phone: "(608) 555-0192",
};

const delivery = { ...billing, fullName: "Grace Hopper", line1: "2 Compiler Way" };

before(async () => {
  await migrateLoginDatabase();
});

beforeEach(async () => {
  await emptyAccountTables();
  setRentalStoreForTests(null);
});

after(async () => {
  setRentalStoreForTests(null);
  await finishDatabase();
});

async function member(username: string) {
  const [row] = await db()
    .insert(users)
    .values({ email: `${username}@example.com`, username, passwordHash: "not-a-login-secret" })
    .returning({ id: users.id });
  assert.ok(row);
  return row.id;
}

test("postgres keeps a cart across store instances and isolates members", async () => {
  const ada = await member("ada-cart");
  const bey = await member("bey-cart");
  const first = new PostgresRentalStore();
  const line = await addCartLine({ memberId: ada, slug: "paper-moons", format: "DVD" }, first);
  const second = new PostgresRentalStore();
  const cart = await getCart(ada, second);
  assert.deepEqual(cart.lines.map((item) => item.format), ["DVD"]);
  assert.equal(cart.lines[0]?.priceCents, 0);
  assert.equal(cart.lines[0]?.id, line.id);
  assert.deepEqual(await getCart(bey, second), { memberId: bey, lines: [], count: 0, subtotalCents: 0 });
  assert.equal(await second.removeLine(bey, line.id), false);
  assert.equal((await getCart(ada, second)).count, 1);
});

test("a repeated format and a concurrent insert stay one line", async () => {
  const ada = await member("ada-race");
  const rental = new PostgresRentalStore();
  const [first, second] = await Promise.all([
    addCartLineResult({ memberId: ada, slug: "made", format: "4K UHD" }, rental),
    addCartLineResult({ memberId: ada, slug: "made", format: "4K UHD" }, rental),
  ]);
  assert.equal(first.line.id, second.line.id);
  assert.equal(first.line.priceCents, 0);
  assert.deepEqual([first.alreadyPresent, second.alreadyPresent].sort(), [false, true]);
  const other = await addCartLineResult({ memberId: ada, slug: "made", format: "Blu-Ray" }, rental);
  assert.equal(other.alreadyPresent, false);
  assert.notEqual(other.line.id, first.line.id);
  const again = await addCartLineResult({ memberId: ada, slug: "made", format: "Blu-Ray" }, rental);
  assert.equal(again.alreadyPresent, true);
  assert.equal(again.line.id, other.line.id);
  assert.equal((await getCart(ada, new PostgresRentalStore())).count, 2);
});

test("a placed rental order survives a new store and stays unshipped", async () => {
  const ada = await member("ada-order");
  const bey = await member("bey-order");
  const rental = new PostgresRentalStore();
  await addCartLine({ memberId: ada, slug: "made", format: "4K UHD" }, rental);
  await addCartLine({ memberId: bey, slug: "night-harbor", format: "Blu-Ray" }, rental);
  const input = {
    memberId: ada,
    idempotencyKey: "ground-once",
    shippingMethod: "ground",
    billing,
    delivery,
    termsAccepted: true,
    notes: "Gate code 12",
    lineIds: (await getCart(ada, rental)).lines.map((line) => line.id),
  };
  const [first, second] = await Promise.all([placeOrder(input, rental), placeOrder(input, rental)]);
  assert.equal(first.ok && second.ok, true);
  if (!first.ok || !second.ok) return;
  assert.equal(first.order.id, second.order.id);
  assert.equal(first.replayed || second.replayed, true);
  assert.equal((await getCart(ada, new PostgresRentalStore())).count, 0);
  assert.equal((await getCart(bey, rental)).count, 1);

  const orders = await listMemberOrders(ada);
  assert.equal(orders.length, 1);
  assert.equal(orders[0]?.status, "placed");
  assert.equal(orders[0]?.shipped, false);
  assert.equal(orders[0]?.totalCents, 0);
  assert.equal((await listMemberOrders(bey)).length, 0);

  const replay = await placeOrder(input, new PostgresRentalStore());
  assert.equal(replay.ok, true);
  if (!replay.ok) return;
  assert.equal(replay.replayed, true);
  assert.equal(replay.order.id, first.order.id);
  assert.equal(replay.order.shipped, false);
  assert.equal(replay.order.emailSent, false);
  assert.equal(replay.order.notes, "Gate code 12");
  assert.equal(replay.order.billing.phone, "(608) 555-0192");
});

test("postgres orders only the selected discs and keeps the rest", async () => {
  const ada = await member("ada-subset");
  const rental = new PostgresRentalStore();
  const keep = await addCartLine({ memberId: ada, slug: "paper-moons", format: "DVD" }, rental);
  const chosen = await addCartLine({ memberId: ada, slug: "made", format: "4K UHD" }, rental);
  const placed = await placeOrder({
    memberId: ada,
    idempotencyKey: "ground-subset",
    shippingMethod: "ground",
    billing,
    delivery,
    termsAccepted: true,
    lineIds: [chosen.id],
  }, rental);
  assert.equal(placed.ok, true);
  if (!placed.ok) return;
  assert.equal(placed.order.lines.length, 1);
  assert.equal(placed.order.lines[0]?.id, chosen.id);
  assert.equal(placed.order.totalCents, 0);
  const remaining = await getCart(ada, new PostgresRentalStore());
  assert.deepEqual(remaining.lines.map((line) => line.id), [keep.id]);
  const orders = await listMemberOrders(ada);
  assert.equal(orders.length, 1);
  assert.equal(orders[0]?.totalCents, 0);
  const stored = await db()
    .select({ lineId: rentalOrderLines.lineId, slug: rentalOrderLines.slug })
    .from(rentalOrderLines)
    .where(eq(rentalOrderLines.orderId, placed.order.id));
  assert.deepEqual(stored.map((row) => row.lineId), [chosen.id]);
  assert.deepEqual(stored.map((row) => row.slug), [chosen.slug]);
});
