import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { eq, sql } from "drizzle-orm";
import { db } from "../../src/db";
import { auditLog, discCopies, discs, discountCodes, plans, titles } from "../../src/db/schema";
import { requireDisposableTarget } from "../disposable-target";
import { finishDatabase, migrateLoginDatabase } from "../auth/db";
import { emptyShop } from "../support/shop";

const film = { slug: "the-thing", name: "The Thing", kind: "movie", year: 1982, rating: "R", runtimeMinutes: 109, genres: ["Horror"], director: "John Carpenter", cast: ["Kurt Russell"], synopsis: "Ice.", formats: [{ format: "4K UHD", features: ["HDR10"], copies: 2 }, { format: "DVD", copies: 1, replacementCents: 999 }] };
const soon = { ...film, slug: "soon", name: "Soon", comingSoon: true, releaseDate: "2027-03-02", formats: [{ format: "Blu-Ray", copies: 6 }] };
const posters = { "the-thing": { key: "the-thing-aaaaaaaa", color: "#112233", backdrop: "the-thing-bbbbbbbb" } };
let folder = "";

const write = (name: string, value: unknown) => writeFile(path.join(folder, name), JSON.stringify(value));
const seed = () =>
  new Promise<void>((resolve, reject) => {
    const env = { ...process.env, CATALOG_DIR: folder, DATABASE_URL: requireDisposableTarget(process.env.DATABASE_URL) };
    execFile(process.execPath, ["--import", "tsx", "scripts/import-catalog.ts"], { env }, (error, _out, stderr) => (error ? reject(new Error(stderr)) : resolve()));
  });
const rows = async () => ({
  titles: await db().select().from(titles).orderBy(titles.slug),
  discs: await db().select().from(discs).orderBy(discs.id),
  copies: await db().select().from(discCopies).orderBy(discCopies.id),
  plans: await db().select().from(plans).orderBy(plans.slug),
});

before(async () => {
  await migrateLoginDatabase();
  await emptyShop();
  folder = await mkdtemp(path.join(tmpdir(), "choovie-seed-"));
  await write("titles.json", [film, soon]);
  await write("posters.json", posters);
});
after(async () => {
  await emptyShop();
  await db().delete(plans);
  await db().delete(discountCodes).where(eq(discountCodes.code, "20OFF"));
  await finishDatabase();
  await rm(folder, { recursive: true });
});

test("a second import leaves every row as it was, and keeps what staff and rentals changed", async () => {
  await seed();
  const first = await rows();
  assert.equal(first.titles.length, 2);
  assert.equal(first.copies.length, 3, "a coming soon title has no copies");
  assert.deepEqual([first.titles[1]!.posterKey, first.titles[1]!.backdropKey, first.titles[0]!.posterKey], ["the-thing-aaaaaaaa", "the-thing-bbbbbbbb", null]);
  await seed();
  assert.deepEqual(await rows(), first);

  // One copy is out, one was sold, staff hid the title and confirmed the DVD.
  const [out, lost] = first.copies;
  await db().update(discCopies).set({ status: "out" }).where(eq(discCopies.id, out!.id));
  await db().update(discCopies).set({ status: "sold" }).where(eq(discCopies.id, lost!.id));
  await db().update(titles).set({ hidden: true }).where(eq(titles.slug, "the-thing"));
  await db().update(discs).set({ previewData: false, features: ["Mono"], replacementCents: 1234 }).where(eq(discs.format, "DVD"));
  const changed = await rows();
  await seed();
  assert.deepEqual(await rows(), changed);
});

test("new facts, formats and copies in the file are added", async () => {
  await write("titles.json", [{ ...film, synopsis: "Better text.", formats: [{ format: "4K UHD", features: ["HDR10", "Dolby Vision"], copies: 4 }, film.formats[1], { format: "Blu-Ray", copies: 1 }] }, { ...soon, comingSoon: undefined }]);
  const before = await rows();
  await seed();
  const now = await rows();
  const thing = now.titles.find((row) => row.slug === "the-thing")!;
  assert.equal(thing.synopsis, "Better text.");
  const stock = await db().select({ format: discs.format, copies: sql<number>`count(${discCopies.id})::int` }).from(discs).leftJoin(discCopies, eq(discCopies.discId, discs.id)).where(eq(discs.titleId, thing.id)).groupBy(discs.id).orderBy(discs.format);
  assert.deepEqual(stock.map((row) => [row.format, row.copies]), [["4K UHD", 4], ["Blu-Ray", 1], ["DVD", 1]]);
  for (const copy of before.copies) assert.deepEqual(now.copies.find((row) => row.id === copy.id), copy, "present copies are untouched");
  assert.equal(now.copies.length, before.copies.length + 2 + 1 + 6, "a film that came out gets its copies");
});

test("facts and copies that staff changed stay, the other news arrives", async () => {
  const [thing] = await db().select().from(titles).where(eq(titles.slug, "the-thing"));
  await db().update(titles).set({ name: "The Thing (staff)", rating: null }).where(eq(titles.id, thing!.id));
  await db().insert(auditLog).values({ action: "title.edited", entity: "title", entityId: thing!.id, data: { title: "The Thing (staff)", changed: ["name", "rating"] } });
  const [dvd] = await db().select().from(discs).where(eq(discs.format, "DVD"));
  const copies = await db().$count(discCopies, eq(discCopies.discId, dvd!.id));
  try {
    await write("titles.json", [{ ...film, name: "The Thing 2", director: "J. Carpenter", formats: [{ format: "DVD", features: ["Stereo"], copies: 9, replacementCents: 1 }] }]);
    await seed();
    const [now] = await db().select().from(titles).where(eq(titles.slug, "the-thing"));
    assert.deepEqual([now!.name, now!.rating, now!.director], ["The Thing (staff)", null, "J. Carpenter"]);
    assert.deepEqual((await db().select().from(discs).where(eq(discs.id, dvd!.id)))[0], dvd, "a confirmed disc keeps its facts");
    assert.equal(await db().$count(discCopies, eq(discCopies.discId, dvd!.id)), copies, "and its copies");
  } finally {
    await db().delete(auditLog).where(eq(auditLog.entityId, thing!.id));
  }
});
