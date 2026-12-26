// "Coming soon" ends by itself when the release day starts in Milwaukee, in every place at the same moment.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { after, before, beforeEach, describe, test } from "node:test";
import { eq, inArray } from "drizzle-orm";
import { GET } from "../../src/app/api/search/route";
import { db } from "../../src/db";
import { discCopies, discs, titles } from "../../src/db/schema";
import { startPlan } from "../../src/lib/account/subscription";
import { clearCatalogCache } from "../../src/lib/catalog/cache";
import { getTitle, listTitles, relatedTitles, searchTitles, shelf } from "../../src/lib/catalog/queries";
import { comingSoonNow, isComingSoon, isOut } from "../../src/lib/catalog/release";
import { rebuildSearchIndex } from "../../src/lib/catalog/search-index";
import { resumeTypesense, typesense } from "../../src/lib/catalog/typesense";
import { parseCatalogQuery } from "../../src/lib/catalog/url";
import { setClockForTests } from "../../src/lib/clock";
import { addToQueue, readQueue } from "../../src/lib/queue/queue";
import { discsOnShelf } from "../../src/lib/queue/suggest";
import { placeOrderInBox, PlacementError } from "../../src/lib/rentals/placement";
import { searchTitles as staffTitles, type TitleFilter } from "../../src/lib/staff/stock";
import { finishDatabase, migrateLoginDatabase } from "../auth/db";
import { usePreviewGateway } from "../support/fake-cards";
import { addDisc, addMember, ADDRESS, emptyShop, fullOrder } from "../support/shop";

const RELEASE = new Date("2027-01-05T00:00:00Z");
/** Milwaukee time, so UTC is already on the next day at 23:30. */
const MOMENTS: [name: string, at: string, soon: boolean][] = [
  ["the day before, 00:30", "2027-01-04T00:30:00-06:00", true],
  ["the day before, 23:30", "2027-01-04T23:30:00-06:00", true],
  ["the day itself, 00:30", "2027-01-05T00:30:00-06:00", false],
  ["the day itself, 23:30", "2027-01-05T23:30:00-06:00", false],
  ["the day after, 00:30", "2027-01-06T00:30:00-06:00", false],
  ["the day after, 23:30", "2027-01-06T23:30:00-06:00", false],
];
const live = Boolean(process.env.TYPESENSE_API_KEY);
const saved = { ...process.env };

const inShop = (slug: string) => ({ slug, sortName: slug, posterKey: `${slug}-00000000`, posterColor: "#222222", genres: ["Horror"], year: 2026 });
const has = (items: { slug: string }[], slug: string) => items.some((item) => item.slug === slug);
const section = async (name: "movies" | "coming-soon", more = {}) => listTitles(parseCatalogQuery(name, more));
const staffHas = async (filter: TitleFilter, slug: string) => has((await staffTitles("", filter, 1)).rows, slug);

// The home page's list module also loads components, and Node can't read their style sheets.
createRequire(__filename).extensions[".css"] = () => {};
let readHome: typeof import("../../src/components/home/data").readHome;

let ada: string;
let disc: Record<"copy" | "empty" | "undated" | "out", string>;
/** Tests about one moment start with nothing remembered. */
const at = (moment: string) => {
  clearCatalogCache();
  setClockForTests(moment);
};
const order = async (discId: string) => {
  const discIds = await fullOrder([discId]);
  const address = { ...ADDRESS, email: "ada@example.com", country: "US" };
  return db().transaction((tx) => placeOrderInBox(tx, { memberId: ada, discIds, idempotencyKey: randomUUID(), service: "ground", billing: address, delivery: address }));
};
const refused = (code: string) => (error: unknown) => error instanceof PlacementError && error.code === code;

before(async () => {
  ({ readHome } = await import("../../src/components/home/data"));
  await migrateLoginDatabase();
});
beforeEach(async () => {
  usePreviewGateway();
  resumeTypesense();
  await emptyShop();
  at("2027-01-02T12:00:00-06:00");
  disc = {
    copy: await addDisc({ name: "Werwulf", comingSoon: true, releaseDate: RELEASE, ...inShop("copy"), popularity: 9 }),
    empty: await addDisc({ name: "Werwulf Two", comingSoon: true, releaseDate: RELEASE, copies: 0, ...inShop("empty") }),
    undated: await addDisc({ name: "Werwulf Three", comingSoon: true, ...inShop("undated") }),
    out: await addDisc({ name: "Halloween", ...inShop("out") }),
  };
  ada = await addMember();
  assert.ok((await startPlan(ada, "cinematic-gold", null)).ok);
});
after(async () => {
  setClockForTests(null);
  await emptyShop();
  await finishDatabase();
});

for (const [name, moment, soon] of MOMENTS) {
  test(`${name}: ${soon ? "still coming soon" : "a normal title"} everywhere`, async () => {
    at(moment);
    // Home page and shelves
    const home = await readHome();
    assert.deepEqual([has(home.soon, "copy"), has(home.hero, "copy")], [soon, !soon]);
    assert.equal(has(await shelf({ section: "movies" }), "copy"), !soon);
    // Lists and their filter counts
    const [coming, movies] = [await section("coming-soon"), await section("movies")];
    assert.deepEqual([has(coming.items, "copy"), coming.total, coming.facets.genres[0]?.count], [soon, soon ? 3 : 1, soon ? 3 : 1]);
    assert.deepEqual([has(movies.items, "copy"), movies.total, movies.facets.genres[0]?.count], [!soon, soon ? 1 : 3, soon ? 1 : 3]);
    // Title page, search and related titles
    assert.deepEqual([(await getTitle("copy"))?.comingSoon, (await getTitle("empty"))?.comingSoon], [soon, soon]);
    assert.equal((await searchTitles("werwulf")).items.find((item) => item.slug === "copy")?.comingSoon, soon);
    assert.equal(has(await relatedTitles("out"), "copy"), !soon);
    // Queue and its suggestions
    assert.equal(has(await discsOnShelf(ada), "copy"), !soon);
    for (const id of [disc.copy, disc.empty, disc.undated]) await addToQueue(ada, id);
    assert.deepEqual((await readQueue(ada)).map((item) => [item.state, item.releaseDay]), soon ? [["soon", "2027-01-05"], ["soon", "2027-01-05"], ["soon", null]] : [["ready", null], ["out", null], ["soon", null]]);
    // Staff
    assert.deepEqual([await staffHas("coming-soon", "copy"), await staffHas("low", "copy"), await staffHas("none-left", "empty")], [soon, !soon, !soon]);
    assert.equal((await staffTitles("", "all", 1)).rows.find((row) => row.slug === "copy")?.comingSoon, soon);
    // Orders
    await assert.rejects(() => order(disc.empty), refused(soon ? "not_available" : "out_of_stock"));
    if (soon) await assert.rejects(() => order(disc.copy), refused("not_available"));
    else assert.equal((await order(disc.copy)).slot, 1);
    // A title without a date waits for staff.
    assert.ok(has(home.soon, "undated") && (await getTitle("undated"))?.comingSoon && (await staffHas("coming-soon", "undated")));
    await assert.rejects(() => order(disc.undated), refused("not_available"));
  });
}

test("what was remembered a minute before midnight is not shown after it", async () => {
  at("2027-01-04T23:59:30-06:00");
  const seen = async () => [has((await readHome()).soon, "copy"), has(await shelf({ section: "coming-soon" }), "copy"), (await section("coming-soon")).facets.genres[0]?.count];
  assert.deepEqual(await seen(), [true, true, 3]);
  setClockForTests("2027-01-05T00:00:00-06:00");
  assert.deepEqual(await seen(), [false, false, 1]);
});

test("staff can move the day: a later one brings coming soon back, unticking ends it early", async () => {
  at("2027-01-05T12:00:00-06:00");
  await db().update(titles).set({ releaseDate: new Date("2027-01-19T00:00:00Z") }).where(eq(titles.slug, "copy"));
  assert.equal((await getTitle("copy"))?.comingSoon, true);
  await assert.rejects(() => order(disc.copy), refused("not_available"));
  await db().update(titles).set({ comingSoon: false }).where(inArray(titles.slug, ["copy", "undated"]));
  assert.deepEqual([(await getTitle("copy"))?.comingSoon, (await getTitle("undated"))?.comingSoon], [false, false]);
  assert.ok(await order(disc.copy));
});

test("the rule in code and the rule in the database never disagree, also in summer time", async () => {
  await db().update(titles).set({ releaseDate: new Date("2027-07-06T00:00:00Z") }).where(eq(titles.slug, "empty"));
  for (const moment of [...MOMENTS.map(([, when]) => when), "2027-07-05T23:30:00-05:00", "2027-07-06T00:30:00-05:00"]) {
    const when = new Date(moment);
    const rows = await db().select({ comingSoon: titles.comingSoon, releaseDate: titles.releaseDate, soon: comingSoonNow(when), out: isOut(when) }).from(titles);
    assert.equal(rows.length, 4);
    for (const { soon, out, ...row } of rows) assert.deepEqual([soon, out], [isComingSoon(row, when), !isComingSoon(row, when)], moment);
  }
  assert.equal(isComingSoon({ comingSoon: true, releaseDate: new Date("2027-07-06T00:00:00Z") }, new Date("2027-07-05T23:30:00-05:00")), true);
  assert.equal(isComingSoon({ comingSoon: true, releaseDate: new Date("2027-07-06T00:00:00Z") }, new Date("2027-07-06T00:30:00-05:00")), false);
});

describe("search with Typesense", { skip: live ? false : "no TYPESENSE_API_KEY" }, () => {
  before(() => {
    process.env.TYPESENSE_COLLECTION = `${saved.TYPESENSE_COLLECTION || "titles"}_release_test`;
  });
  after(async () => {
    const alias = process.env.TYPESENSE_COLLECTION!;
    const { collection_name } = (await (await typesense(`/aliases/${alias}`)).json()) as { collection_name: string };
    await typesense(`/aliases/${alias}`, { method: "DELETE" });
    await typesense(`/collections/${collection_name}`, { method: "DELETE" });
    if (saved.TYPESENSE_COLLECTION === undefined) delete process.env.TYPESENSE_COLLECTION;
    else process.env.TYPESENSE_COLLECTION = saved.TYPESENSE_COLLECTION;
  });
  test("an index made before the release day needs no change on it", async () => {
    await rebuildSearchIndex();
    for (const [name, moment, soon] of MOMENTS) {
      at(moment);
      // With a typo, so only Typesense can have found it.
      const { items } = (await (await GET(new Request("http://localhost/api/search?s=werwulff"))).json()) as { items: { slug: string; comingSoon: boolean }[] };
      assert.equal(items.find((item) => item.slug === "copy")?.comingSoon, soon, name);
      assert.deepEqual([has((await section("coming-soon", { s: "werwulff" })).items, "copy"), has((await section("movies", { s: "werwulff" })).items, "copy")], [soon, !soon], name);
    }
  });
});
