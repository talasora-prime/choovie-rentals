// Titles that everyone sees the same are kept in memory. A change by staff and a new order must show at once all the same.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, beforeEach, test } from "node:test";
import { eq } from "drizzle-orm";
import { db } from "../../src/db";
import { discCopies, discs, titles, users } from "../../src/db/schema";
import { readHome } from "../../src/components/home/data";
import { startPlan } from "../../src/lib/account/subscription";
import { addToCart } from "../../src/lib/cart/service";
import { clearCatalogCache } from "../../src/lib/catalog/cache";
import { getTitle, listTitles, relatedTitles, shelf } from "../../src/lib/catalog/queries";
import { parseCatalogQuery } from "../../src/lib/catalog/url";
import { placeOrder } from "../../src/lib/checkout/service";
import { setClockForTests } from "../../src/lib/clock";
import { addCopies, moveCopy, readTitle, updateTitle } from "../../src/lib/staff/stock";
import { setTitleHidden } from "../../src/lib/staff/titles";
import { finishDatabase, migrateLoginDatabase } from "../auth/db";
import { usePreviewGateway } from "../support/fake-cards";
import { addDiscs, addMember, ADDRESS, emptyShop } from "../support/shop";

before(() => migrateLoginDatabase());
beforeEach(async () => {
  usePreviewGateway();
  setClockForTests(null);
  await emptyShop();
  clearCatalogCache();
});
after(finishDatabase);

const movies = () => listTitles(parseCatalogQuery("movies", {}));
const inStock = () => listTitles(parseCatalogQuery("movies", { stock: "1" }));

/** What visitors see of a title, everywhere it stands. Also fills the memory. */
async function seen(slug: string, other: string) {
  const [list, shown, home, title, related, chosen] = await Promise.all([movies(), shelf({ section: "movies", limit: 50 }), readHome(), getTitle(slug), relatedTitles(other, 50), inStock()]);
  const find = (items: { slug: string; name: string; discs: { available: number }[] }[]) => { const item = items.find((one) => one.slug === slug); return item ? `${item.name} ${item.discs[0]?.available}` : "gone"; };
  return { places: [find(list.items), find(shown), find(home.hero), title ? find([title]) : "gone", find(related)], total: list.total, inStock: chosen.items.some((item) => item.slug === slug) };
}

async function twoTitles() {
  await addDiscs(2, { genres: ["Drama"], posterKey: "none" });
  const [one, two] = await db().select().from(titles);
  const [admin] = await db().insert(users).values({ email: `${randomUUID()}@example.com`, username: randomUUID(), role: "admin" }).returning();
  const [disc] = await db().select().from(discs).where(eq(discs.titleId, one!.id));
  return { one: one!, two: two!, disc: disc!, staff: { id: admin!.id } };
}

test("a changed name, a hidden title and new copies show at once, on every page", async () => {
  const { one, two, disc, staff } = await twoTitles();
  assert.deepEqual(await seen(one.slug, two.slug), { places: Array(5).fill(`${one.name} 1`), total: 2, inStock: true });

  const page = (await readTitle(one.slug))!;
  const facts = { name: "New name", year: one.year, rating: "", runtimeMinutes: null, director: "", cast: [], genres: ["Drama"], label: "", synopsis: "", trailerUrl: "", releaseDate: null, comingSoon: false };
  const saved = await updateTitle(staff, one.id, facts, page.updatedAt.toISOString());
  assert.ok(saved.ok, saved.message);
  assert.deepEqual((await seen(one.slug, two.slug)).places, Array(5).fill("New name 1"));

  assert.ok((await addCopies(staff, { discId: disc.id, count: 2 })).ok);
  assert.deepEqual((await seen(one.slug, two.slug)).places, Array(5).fill("New name 3"));

  assert.ok((await setTitleHidden(staff, { titleId: one.id, hidden: true })).ok);
  assert.deepEqual(await seen(one.slug, two.slug), { places: Array(5).fill("gone"), total: 1, inStock: false });
});

test("a copy that staff set aside is out of stock at once", async () => {
  const { one, two, disc, staff } = await twoTitles();
  await seen(one.slug, two.slug);
  const [copy] = await db().select().from(discCopies).where(eq(discCopies.discId, disc.id));
  assert.ok((await moveCopy(staff, { copyId: copy!.id, to: "damaged", note: "cracked" })).ok);
  assert.deepEqual(await seen(one.slug, two.slug), { places: Array(5).fill(`${one.name} 0`), total: 2, inStock: false });
});

test("an order that takes the last copy is seen at once", async () => {
  const ada = await addMember("ada");
  assert.ok((await startPlan(ada, "cinematic-gold", null)).ok);
  const order = [...(await addDiscs(1, { name: "Last copy", genres: ["Drama"], posterKey: "none" })), ...(await addDiscs(5, { copies: 3, genres: ["Drama"], posterKey: "none" }))];
  const [last] = await db().select({ slug: titles.slug, name: titles.name }).from(titles).innerJoin(discs, eq(discs.titleId, titles.id)).where(eq(discs.id, order[0]!));
  const [other] = await db().select({ slug: titles.slug }).from(titles).innerJoin(discs, eq(discs.titleId, titles.id)).where(eq(discs.id, order[1]!));
  for (const id of order) await addToCart(ada, id);
  assert.equal((await seen(last!.slug, other!.slug)).inStock, true);
  const placed = await placeOrder({ id: ada, email: "ada@example.com" }, { key: randomUUID(), discIds: order, service: "ground", shipping: ADDRESS, billing: null, notes: "", termsAccepted: true, shownCents: 0 });
  assert.ok(placed.ok);
  assert.deepEqual(await seen(last!.slug, other!.slug), { places: Array(5).fill(`${last!.name} 0`), total: order.length, inStock: false });
});

test("stock on lists and title pages is right even when another process changed it", async () => {
  const { one, disc } = await twoTitles();
  await Promise.all([movies(), getTitle(one.slug)]);
  await db().update(discCopies).set({ status: "lost" }).where(eq(discCopies.discId, disc.id));
  assert.equal((await movies()).items.find((item) => item.slug === one.slug)!.discs[0]!.available, 0);
  assert.equal((await getTitle(one.slug))!.discs[0]!.available, 0);
});

test("on the release day a coming title moves to the movies, without waiting for the memory", async () => {
  const { one } = await twoTitles();
  await db().update(titles).set({ comingSoon: true, releaseDate: new Date("2027-03-02T00:00:00Z") }).where(eq(titles.id, one.id));
  setClockForTests("2027-03-02T05:59:00Z"); // 11:59 p.m. in Milwaukee
  assert.equal((await movies()).total, 1);
  setClockForTests("2027-03-02T06:01:00Z");
  assert.equal((await movies()).total, 2);
  setClockForTests(null);
});
