import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { addToQueue, moveInQueue, QUEUE_LIMIT, queuedIds, QueueError, readQueue, removeFromQueue } from "../../src/lib/queue/queue";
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
