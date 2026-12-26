import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { addAllToQueue, addToQueue, changeFormat, moveInQueue, QUEUE_LIMIT, queuedIds, QueueError, readQueue, removeAllFromQueue, removeFromQueue } from "../../src/lib/queue/queue";
import { eq } from "drizzle-orm";
import { db } from "../../src/db";
import { cartLines, discCopies, discs } from "../../src/db/schema";
import { readFormats } from "../../src/lib/queue/discs";
import { discsOnShelf } from "../../src/lib/queue/suggest";
import { newDiscCode } from "../../src/lib/rentals/codes";
import { finishDatabase, migrateLoginDatabase } from "../auth/db";
import { addDisc, addDiscs, addMember, emptyShop } from "../support/shop";

before(() => migrateLoginDatabase());
beforeEach(emptyShop);
after(finishDatabase);

const refused = (code: string) => (error: unknown) => error instanceof QueueError && error.code === code;

test("a queue is saved per member, in order", async () => {
  const ada = await addMember("ada");
  const bey = await addMember("bey");
  const [first, second, third] = await addDiscs(3);
  await addToQueue(ada, first!);
  await addToQueue(ada, second!);
  assert.equal((await addToQueue(ada, first!)).added, false);
  await addToQueue(ada, third!);
  assert.deepEqual(await queuedIds(ada), [first, second, third]);
  assert.deepEqual(await moveInQueue(ada, third!, 0), [third, first, second]);
  assert.deepEqual(await moveInQueue(ada, third!, 1), [first, third, second]);
  assert.deepEqual(await removeFromQueue(ada, first!), [third, second]);
  assert.deepEqual((await addToQueue(ada, first!, 1)).ids, [third, first, second]);
  assert.deepEqual(await queuedIds(ada), [third, first, second]);
  assert.deepEqual(await queuedIds(bey), []);
  await assert.rejects(() => removeFromQueue(bey, first!), refused("not_in_queue"));
});

test("a wish list holds 100 discs and says so at 101", async () => {
  const ada = await addMember();
  const ids = await addDiscs(QUEUE_LIMIT + 1, { copies: 0 });
  for (const id of ids.slice(0, QUEUE_LIMIT)) await addToQueue(ada, id);
  await assert.rejects(() => addToQueue(ada, ids[QUEUE_LIMIT]!), refused("queue_full"));
  assert.equal((await queuedIds(ada)).length, 100);
});

test("adds at the same moment keep every disc once", async () => {
  const ada = await addMember();
  const [left, right, same] = await addDiscs(3);
  await Promise.all([addToQueue(ada, left!), addToQueue(ada, right!)]);
  assert.deepEqual(new Set(await queuedIds(ada)), new Set([left, right]));
  const twice = await Promise.all([addToQueue(ada, same!), addToQueue(ada, same!)]);
  assert.deepEqual(twice.map((result) => result.added).sort(), [false, true]);
  assert.equal((await queuedIds(ada)).length, 3);
});

test("the queue says what is on the shelf, out, not released or gone", async () => {
  const ada = await addMember();
  const ready = await addDisc({ name: "Made" });
  const out = await addDisc({ name: "Out", copies: 0 });
  const soon = await addDisc({ name: "Soon", comingSoon: true, releaseDate: new Date("2027-03-03T00:00:00Z") });
  const tv = await addDisc({ name: "Fallout", kind: "show", seasonNumber: 2, discNumber: 1 });
  for (const id of [ready, out, soon, tv]) await addToQueue(ada, id);
  const queue = await readQueue(ada);
  assert.deepEqual(queue.map((disc) => disc.state), ["ready", "out", "soon", "ready"]);
  assert.equal(queue[2]!.releaseDay, "2027-03-03");
  assert.equal(queue[3]!.discLabel, "Season 2, disc 1");
  await assert.rejects(async () => addToQueue(ada, await addDisc({ name: "Hidden", hidden: true })), refused("unknown_disc"));
});

test("the discs of a season are added at once, all or none, and taken out again", async () => {
  const ada = await addMember();
  const [film, one, two, three] = await addDiscs(4);
  await addToQueue(ada, two!);
  await addToQueue(ada, film!);
  assert.deepEqual(await addAllToQueue(ada, [one!, two!, three!, one!]), { ids: [two, film, one, three], added: [one, three] });
  assert.deepEqual(await addAllToQueue(ada, [one!, two!]), { ids: [two, film, one, three], added: [] });
  await assert.rejects(async () => addAllToQueue(ada, [(await addDisc()), await addDisc({ hidden: true })]), refused("unknown_disc"));
  assert.deepEqual(await removeAllFromQueue(ada, [one!, three!]), [two, film]);
  assert.deepEqual(await removeAllFromQueue(ada, [one!, three!]), [two, film], "undo twice changes nothing");
  const many = await addDiscs(QUEUE_LIMIT - 3, { copies: 0 });
  assert.equal((await addAllToQueue(ada, many)).ids.length, QUEUE_LIMIT - 1);
  await assert.rejects(() => addAllToQueue(ada, [one!, three!]), refused("queue_full"));
  assert.equal((await queuedIds(ada)).length, QUEUE_LIMIT - 1, "none of the two was added");
  assert.equal((await addAllToQueue(ada, [one!, two!])).ids.length, QUEUE_LIMIT, "a queued disc needs no place");
});

test("a season added twice at the same moment is in the queue once", async () => {
  const ada = await addMember();
  const season = await addDiscs(3);
  const both = await Promise.all([addAllToQueue(ada, season), addAllToQueue(ada, season)]);
  assert.deepEqual(both.map((one) => one.added.length).sort(), [0, 3]);
  assert.deepEqual(await queuedIds(ada), season);
});

test("another format of the same title takes the place of a disc, also in a full queue", async () => {
  const ada = await addMember("ada");
  const bey = await addMember("bey");
  const uhd = await addDisc({ slug: "made", name: "Made", format: "4K UHD" });
  const dvd = await addFormat(uhd, "DVD");
  const others = await addDiscs(QUEUE_LIMIT - 1);
  await addAllToQueue(ada, [others[0]!, uhd, ...others.slice(1)]);
  await addToQueue(bey, uhd);
  await db().insert(cartLines).values({ memberId: ada, slug: "made", title: "Made", format: "4K UHD" });
  const changed = await changeFormat(ada, uhd, dvd);
  assert.equal(changed.length, QUEUE_LIMIT);
  assert.equal(changed[1], dvd);
  assert.deepEqual(await queuedIds(ada), changed);
  assert.equal((await db().select().from(cartLines)).length, 0, "the order being built doesn't keep the old format");
  assert.deepEqual(await queuedIds(bey), [uhd]);
  await assert.rejects(() => changeFormat(ada, uhd, dvd), refused("not_in_queue"));
  await assert.rejects(() => changeFormat(ada, dvd, others[3]!), refused("unknown_disc"), "not another title");
  assert.deepEqual(await changeFormat(ada, dvd, uhd), [others[0], uhd, ...others.slice(1)], "undo");
});

test("changing to a format that is queued already leaves one of the two", async () => {
  const ada = await addMember();
  const uhd = await addDisc({ slug: "made", name: "Made", format: "4K UHD" });
  const dvd = await addFormat(uhd, "DVD");
  const film = await addDisc();
  await addAllToQueue(ada, [uhd, film, dvd]);
  assert.deepEqual(await changeFormat(ada, uhd, dvd), [dvd, film]);
  assert.deepEqual(await queuedIds(ada), [dvd, film]);
});

test("the queue page knows the formats and stock of its titles, the fill button prefers the member's format", async () => {
  const ada = await addMember();
  const uhd = await addDisc({ slug: "made", name: "Made", format: "4K UHD" });
  const dvd = await addFormat(uhd, "DVD", 1);
  const blu = await addFormat(uhd, "Blu-Ray");
  const formats = (await readFormats(["made"])).made!;
  assert.deepEqual(new Set(formats.map((one) => `${one.discId} ${one.format} ${one.inStock}`)), new Set([`${uhd} 4K UHD true`, `${dvd} DVD true`, `${blu} Blu-Ray false`]));
  assert.deepEqual(await readFormats([]), {});
  const first = async (liked: Parameters<typeof discsOnShelf>[2]) => (await discsOnShelf(ada, 10, liked)).map((disc) => disc.discId);
  assert.deepEqual(await first("DVD"), [dvd]);
  assert.deepEqual(await first("Blu-Ray"), [uhd], "only what is on the shelf");
  assert.deepEqual(await first(null), [uhd]);
});

/** Another disc of the title of this one. */
async function addFormat(discId: string, format: "DVD" | "Blu-Ray", copies = 0): Promise<string> {
  const [title] = await db().select({ id: discs.titleId }).from(discs).where(eq(discs.id, discId));
  const [row] = await db().insert(discs).values({ titleId: title!.id, format }).returning({ id: discs.id });
  if (copies > 0) await db().insert(discCopies).values({ discId: row!.id, code: newDiscCode() });
  return row!.id;
}
