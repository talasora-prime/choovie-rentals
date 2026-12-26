// The search index follows what staff change, without a command, also when the search server was away at that moment.
import assert from "node:assert/strict";
import { after, afterEach, before, beforeEach, describe, mock, test } from "node:test";
import { eq } from "drizzle-orm";
import { db } from "../../src/db";
import { titles, users } from "../../src/db/schema";
import { listTitles, searchTitles } from "../../src/lib/catalog/queries";
import { rebuildSearchIndex, repairSearchIndex, titleChanged } from "../../src/lib/catalog/search-index";
import { matchingSlugs, resumeTypesense, typesense } from "../../src/lib/catalog/typesense";
import { parseCatalogQuery } from "../../src/lib/catalog/url";
import { runEmails } from "../../src/lib/rentals/jobs";
import { updateTitle, type TitleFacts } from "../../src/lib/staff/stock";
import { setTitleHidden } from "../../src/lib/staff/titles";
import { finishDatabase, migrateLoginDatabase } from "../auth/db";
import { emptyShop } from "../support/shop";

const live = Boolean(process.env.TYPESENSE_API_KEY);
const saved = { collection: process.env.TYPESENSE_COLLECTION, port: process.env.TYPESENSE_PORT };
const restore = (name: string, value: string | undefined) => (value === undefined ? delete process.env[name] : (process.env[name] = value));
const alias = `titles_sync_${process.pid}`;
const STAFF = "sync-staff@example.com";

/** Port 9 answers nobody. */
const serverAway = () => { process.env.TYPESENSE_PORT = "9"; };
const serverBack = () => {
  restore("TYPESENSE_PORT", saved.port);
  resumeTypesense();
};
/** Straight from the index, so Postgres cannot help. */
const inIndex = async (words: string) => {
  resumeTypesense();
  const found = await matchingSlugs(words);
  assert.ok(found, "the search server answers");
  return found;
};
const dropIndex = async () => {
  const answer = await typesense(`/aliases/${alias}`, {}, 5000);
  if (!answer.ok) return;
  const { collection_name } = (await answer.json()) as { collection_name: string };
  await typesense(`/aliases/${alias}`, { method: "DELETE" }, 5000);
  await typesense(`/collections/${collection_name}`, { method: "DELETE" }, 10_000);
};

let staff: { id: string };
const read = async (slug: string) => (await db().select().from(titles).where(eq(titles.slug, slug)))[0]!;
const hide = async (slug: string, hidden: boolean) => assert.ok((await setTitleHidden(staff, { titleId: (await read(slug)).id, hidden })).ok);
async function edit(slug: string, over: Partial<TitleFacts>) {
  const row = await read(slug);
  const facts: TitleFacts = { name: row.name, year: row.year, rating: row.rating, runtimeMinutes: row.runtimeMinutes, director: row.director, cast: row.cast, genres: row.genres, label: row.label, synopsis: null, trailerUrl: null, releaseDate: null, comingSoon: row.comingSoon, ...over };
  assert.ok((await updateTitle(staff, row.id, facts, row.updatedAt.toISOString())).ok);
}

describe("the search index follows staff", { skip: live ? false : "TYPESENSE_API_KEY is not set" }, () => {
  before(async () => {
    process.env.TYPESENSE_COLLECTION = alias;
    await migrateLoginDatabase();
  });
  beforeEach(async () => {
    await emptyShop();
    await db().delete(users).where(eq(users.email, STAFF));
    [staff] = (await db().insert(users).values({ email: STAFF, username: "syncstaff", passwordHash: "not-a-login-secret", role: "staff" }).returning({ id: users.id })) as [{ id: string }];
    const film = (slug: string, name: string, over: Partial<typeof titles.$inferInsert> = {}) => ({ slug, name, sortName: name.toLowerCase(), posterKey: `${slug}-00000000`, genres: ["Horror"], director: "John Carpenter", year: 1982, ...over });
    await db().insert(titles).values([film("the-thing", "The Thing"), film("halloween", "Halloween", { year: 1978, hidden: true }), film("alien", "Alien", { director: "Ridley Scott", year: 1979 })]);
    serverBack();
    await rebuildSearchIndex();
  });
  afterEach(() => {
    mock.restoreAll();
    serverBack();
  });
  after(async () => {
    await dropIndex();
    restore("TYPESENSE_COLLECTION", saved.collection);
    await emptyShop();
    await db().delete(users).where(eq(users.email, STAFF));
    await finishDatabase();
  });

  test("a title that was hidden when the index was built is found as soon as staff show it, and gone when they hide it", async () => {
    assert.deepEqual(await inIndex("halloween"), []);
    await hide("halloween", false);
    assert.deepEqual(await inIndex("halloween"), ["halloween"]);
    assert.deepEqual(await inIndex("haloween"), ["halloween"], "with typos, like every other title");
    assert.deepEqual((await searchTitles("halloween")).items.map((item) => item.slug), ["halloween"]);
    await hide("halloween", true);
    assert.deepEqual(await inIndex("halloween"), []);
    await hide("halloween", true);
  });

  test("new facts are searched at once; year and coming soon are always read from Postgres", async () => {
    await edit("alien", { name: "Alien: Director's Cut", director: null, label: "Arrow", genres: ["Science Fiction"], cast: ["Sigourney Weaver"], year: 1980, comingSoon: true, releaseDate: "2027-05-01" });
    for (const words of ["directors cut", "arrow", "sigourney", "science fiction"]) assert.deepEqual(await inIndex(words), ["alien"], words);
    assert.deepEqual(await inIndex("ridley"), [], "a fact that was removed is not found any more");
    const [card] = (await listTitles(parseCatalogQuery("coming-soon", { s: "sigourney" }))).items;
    assert.deepEqual([card?.slug, card?.year], ["alien", 1980]);
    assert.equal(await repairSearchIndex(), 0, "nothing is left to repair");
  });

  test("with the search server away staff can save, and the job every few minutes catches up", async () => {
    const warned = mock.method(console, "warn", () => {});
    const failed = mock.method(console, "error", () => {});
    serverAway();
    await hide("halloween", false);
    await hide("alien", true);
    await edit("the-thing", { label: "Shout" });
    assert.equal(warned.mock.callCount(), 3);
    const run = await runEmails();
    assert.ok(run.ran && run.result.searchTitles === 0, "the emails still go out");
    assert.equal(failed.mock.callCount(), 1);

    serverBack();
    assert.deepEqual([await inIndex("halloween"), await inIndex("alien"), await inIndex("shout")], [[], ["alien"], []]);
    const next = await runEmails();
    assert.ok(next.ran && next.result.searchTitles === 3);
    assert.deepEqual([await inIndex("halloween"), await inIndex("alien"), await inIndex("shout")], [["halloween"], [], ["the-thing"]]);
    const last = await runEmails();
    assert.ok(last.ran && last.result.searchTitles === 0);
  });

  test("a lost index is built again", async () => {
    await dropIndex();
    mock.method(console, "warn", () => {});
    await titleChanged((await read("alien")).id);
    assert.equal(await repairSearchIndex(), 2);
    assert.deepEqual(await inIndex("alien"), ["alien"]);
  });
});
