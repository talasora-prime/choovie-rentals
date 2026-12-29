// Titles staff add by hand, and the posters they upload.
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { eq } from "drizzle-orm";
import sharp from "sharp";
import { GET } from "../../src/app/media/[...path]/route";
import { db } from "../../src/db";
import { titles, uploadedPosters } from "../../src/db/schema";
import { setClockForTests } from "../../src/lib/clock";
import { posterUrl } from "../../src/lib/media";
import { addTitle, slugOf, type NewTitle } from "../../src/lib/staff/new-title";
import { setPoster } from "../../src/lib/staff/posters";
import { readTitle } from "../../src/lib/staff/stock";
import { audits, emptyEverything, finish, migrateTestDatabase, person, secondDatabase } from "./fixtures";

const empty = () => db().delete(uploadedPosters);
before(migrateTestDatabase);
beforeEach(async () => {
  await emptyEverything();
  await empty();
  setClockForTests("2027-02-01T16:00:00Z");
});
after(async () => {
  await empty();
  await finish();
});

const film = (over: Partial<NewTitle> = {}): NewTitle => ({
  name: "The Third Man", year: 1949, rating: null, runtimeMinutes: 104, director: "Carol Reed", cast: [], genres: ["Thriller"], label: null, synopsis: null, trailerUrl: null,
  releaseDate: null, comingSoon: false, kind: "movie", seasonNumber: null, discNumber: null, episodes: null, format: "4K UHD", replacementCents: 2999, copies: 2, ...over,
});
const tv = (over: Partial<NewTitle> = {}) => film({ name: "Night Shift", year: 2026, kind: "show", seasonNumber: 1, discNumber: 1, episodes: "1-4", ...over });
const picture = (width = 800, height = 1200, background = "#a03020") => sharp({ create: { width, height, channels: 3, background } }).jpeg().toBuffer();
const added = async (staff: { id: string }, input: NewTitle) => {
  const result = await addTitle(staff, input);
  assert.ok(result.ok, result.message);
  return (await readTitle(result.slug))!;
};
const served = (address: string) => GET(new Request(`http://shop.test${address}`), { params: Promise.resolve({ path: address.split("/").slice(2) }) });

test("a new movie has its facts, its format and copies with codes, and is real data", async () => {
  const staff = await person("staff");
  const title = await added(staff, film());
  assert.deepEqual([title.slug, title.sortName, title.source, title.posterKey], ["the-third-man", "third man", "choovie", null]);
  assert.equal(title.discs.length, 1);
  assert.deepEqual([title.discs[0]!.format, title.discs[0]!.replacementCents, title.discs[0]!.previewData], ["4K UHD", 2999, false]);
  assert.equal(new Set(title.discs[0]!.copies.map((copy) => copy.code)).size, 2);
  assert.ok(title.discs[0]!.copies.every((copy) => copy.status === "available" && !copy.previewData));
  assert.ok((await audits("title.added")).length === 1);
});

test("addresses: accents, signs, taken names and names without a letter we can use", async () => {
  assert.equal(slugOf("Breakfast at Tiffany’s"), "breakfast-at-tiffanys");
  assert.equal(slugOf("Amélie & Friends"), "amelie-and-friends");
  assert.equal(slugOf("七人の侍"), "title");
  assert.ok(slugOf("a ".repeat(200)).length <= 90);
  const staff = await person("staff");
  assert.equal((await added(staff, film({ name: "New", year: 2020 }))).slug, "new-2020");
  assert.equal((await added(staff, film())).slug, "the-third-man");
  assert.equal((await added(staff, film({ year: 2030 }))).slug, "the-third-man-2030");
  assert.equal((await added(staff, film({ year: 2030, label: "Criterion" }))).slug, "the-third-man-2030-2");
});

test("the same title twice is refused, also at the same moment", async () => {
  const staff = await person("staff");
  const other = secondDatabase();
  try {
    const both = await Promise.all([addTitle(staff, film()), addTitle(staff, film({ name: "the third man" }), other.database)]);
    assert.equal(both.filter((result) => result.ok).length, 1);
    assert.match(both.find((result) => !result.ok)!.message, /already in the list/);
    assert.equal((await db().select().from(titles)).length, 1);
  } finally {
    await other.close();
  }
});

test("wrong entries are refused and leave nothing behind", async () => {
  const staff = await person("staff");
  const wrong: [Partial<NewTitle>, RegExp][] = [
    [{ name: " " }, /Enter a name/], [{ kind: "game" }, /movie or TV disc/], [{ format: "VHS" }, /format/], [{ replacementCents: Number.NaN }, /replacement cost/], [{ replacementCents: 0 }, /replacement cost/],
    [{ copies: 51 }, /0 to 50/], [{ copies: Number.NaN }, /0 to 50/], [{ year: 12 }, /year/], [{ trailerUrl: "http://example.com" }, /https/], [{ comingSoon: true }, /coming soon/],
    [{ kind: "show" }, /season number/], [{ kind: "show", seasonNumber: 1, discNumber: 0 }, /disc number/],
  ];
  for (const [over, reason] of wrong) {
    const result = await addTitle(staff, film(over));
    assert.ok(!result.ok, JSON.stringify(over));
    assert.match(result.message, reason);
  }
  assert.equal((await db().select().from(titles)).length, 0);
});

test("TV discs of one show belong together, and a new poster goes to the whole season", async () => {
  const staff = await person("staff");
  const one = await added(staff, tv());
  const two = await added(staff, tv({ name: "night shift", discNumber: 2 }));
  const next = await added(staff, tv({ seasonNumber: 2 }));
  assert.deepEqual([one.slug, two.slug, two.seriesSlug, two.seriesName], ["night-shift-s1-d1", "night-shift-s1-d2", "night-shift", "Night Shift"]);
  assert.match((await addTitle(staff, tv())).message, /season 1, disc 1 is already/);
  const saved = await setPoster(staff, { titleId: one.id, picture: await picture() });
  assert.ok(saved.ok, saved.message);
  assert.match(saved.message, /All 2 discs/);
  const key = (await readTitle(one.slug))!.posterKey;
  assert.match(key!, /^night-shift-s1-[0-9a-f]{8}$/);
  assert.equal((await readTitle(two.slug))!.posterKey, key);
  assert.equal((await readTitle(next.slug))!.posterKey, null);
  // A disc that comes later finds the picture of its season.
  assert.equal((await added(staff, tv({ discNumber: 3 }))).posterKey, key);
});

test("an uploaded poster is served in every size, and the import would leave it alone", async () => {
  const staff = await person("staff");
  const title = await added(staff, film());
  const saved = await setPoster(staff, { titleId: title.id, picture: await picture(600, 1000) });
  assert.match(saved.message, /in the shop now/);
  const { posterKey, posterColor } = (await readTitle(title.slug))!;
  assert.match(posterColor!, /^#[0-9a-f]{6}$/);
  for (const [width, type] of [[160, "avif"], [780, "webp"]] as const) {
    const answer = await served(posterUrl(posterKey!, width, type));
    assert.deepEqual([answer.status, answer.headers.get("content-type")], [200, `image/${type}`]);
    assert.match(answer.headers.get("cache-control")!, /immutable/);
    const size = await sharp(Buffer.from(await answer.arrayBuffer())).metadata();
    assert.deepEqual([size.width, size.height], [width, width * 1.5]);
  }
  assert.equal((await served(`/media/b/${posterKey}-640.webp`)).status, 404);
  assert.equal((await served("/media/p/nothing-00000000-160.webp")).status, 404);
  assert.ok((await audits("title.edited")).some((row) => (row.data as { changed: string[] }).changed.includes("posterKey")));
  assert.match((await setPoster(staff, { titleId: title.id, picture: await picture(600, 1000) })).message, /already there/);
});

test("files that are no poster are refused", async () => {
  const staff = await person("staff");
  const title = await added(staff, film());
  const wrong: [Buffer, RegExp][] = [
    [Buffer.alloc(0), /Choose a picture/], [Buffer.from("<svg xmlns='http://www.w3.org/2000/svg' width='800' height='1200'/>"), /JPG, PNG or WebP/], [Buffer.from("not a picture"), /JPG, PNG or WebP/],
    [await picture(200, 300), /only 200 pixels/], [await picture(1200, 800), /stands upright/], [Buffer.alloc(1_000_000), /too big/],
  ];
  for (const [bytes, reason] of wrong) {
    const result = await setPoster(staff, { titleId: title.id, picture: bytes });
    assert.ok(!result.ok);
    assert.match(result.message, reason);
  }
  assert.equal((await db().select().from(uploadedPosters)).length, 0);
  assert.equal((await db().select().from(titles).where(eq(titles.id, title.id)))[0]!.posterKey, null);
});
