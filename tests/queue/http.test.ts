import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { DELETE, GET, PATCH, POST } from "../../src/app/api/queue/route";
import { setSessionMemberForTests } from "../../src/lib/account/member";
import { queuedIds } from "../../src/lib/queue/queue";
import { finishDatabase, migrateLoginDatabase } from "../auth/db";
import { addDisc, addMember, emptyShop, fromPage } from "../support/shop";

before(() => migrateLoginDatabase());
beforeEach(emptyShop);
after(async () => {
  setSessionMemberForTests(undefined);
  await finishDatabase();
});

const send = (method: string, body: unknown, headers?: Record<string, string>) => fromPage("/api/queue", method, body, headers);

test("a visitor sees an empty queue and cannot change one", async () => {
  setSessionMemberForTests(null);
  const seen = await GET();
  assert.equal(seen.status, 200);
  assert.deepEqual(await seen.json(), { signedIn: false, ids: [], count: 0, limit: 100 });
  const refused = await POST(send("POST", { discId: await addDisc() }));
  assert.equal(refused.status, 401);
  assert.equal(((await refused.json()) as { code: string }).code, "signed_out");
});

test("a member adds, moves and removes their own discs, whatever member id the browser sends", async () => {
  const ada = await addMember("ada");
  const bey = await addMember("bey");
  const made = await addDisc({ slug: "made", name: "Made" });
  const other = await addDisc({ name: "Other", format: "DVD" });
  setSessionMemberForTests(ada);
  const added = await POST(send("POST", { slug: "made", format: "4K UHD", memberId: bey, userId: bey }));
  assert.deepEqual(await added.json(), { signedIn: true, ids: [made], count: 1, limit: 100, discId: made, added: true, name: "Made" });
  await POST(send("POST", { discId: other }));
  assert.deepEqual(((await (await PATCH(send("PATCH", { discId: other, place: 0 }))).json()) as { ids: string[] }).ids, [other, made]);
  assert.equal((await PATCH(send("PATCH", { discId: other, place: -1 }))).status, 400);
  assert.deepEqual(((await (await DELETE(send("DELETE", { discId: made }))).json()) as { ids: string[] }).ids, [other]);
  assert.equal((await DELETE(send("DELETE", { discId: made }))).status, 404);
  assert.equal((await POST(send("POST", { slug: "made", format: "DVD" }))).status, 404);
  assert.deepEqual(await queuedIds(bey), []);
});

test("another site cannot change the queue of a signed-in member", async () => {
  const ada = await addMember();
  const discId = await addDisc();
  setSessionMemberForTests(ada);
  for (const origin of ["https://evil.example", "null", ""]) {
    assert.equal((await POST(send("POST", { discId }, { origin }))).status, 403);
  }
  assert.deepEqual(await queuedIds(ada), []);
});

test("a season and a change of format go through the same door", async () => {
  const ada = await addMember();
  const [one, two] = [await addDisc(), await addDisc()];
  setSessionMemberForTests(null);
  assert.equal((await POST(send("POST", { discIds: [one] }))).status, 401);
  setSessionMemberForTests(ada);
  assert.deepEqual(await (await POST(send("POST", { discIds: [one, two] }))).json(), { signedIn: true, ids: [one, two], count: 2, limit: 100, added: [one, two] });
  assert.equal((await PATCH(send("PATCH", { discId: one, to: two }))).status, 404, "another title");
  assert.deepEqual(((await (await DELETE(send("DELETE", { discIds: [one, two] }))).json()) as { ids: string[] }).ids, []);
  for (const discIds of [[], "all", ["x"], [one, null], Array.from({ length: 101 }, () => one), { 0: one }]) {
    assert.equal((await POST(send("POST", { discIds }))).status, 400, JSON.stringify(discIds).slice(0, 40));
    assert.equal((await DELETE(send("DELETE", { discIds }))).status, 400);
  }
  assert.equal((await POST(send("POST", { discIds: [one] }, { origin: "https://evil.example" }))).status, 403);
  assert.deepEqual(await queuedIds(ada), []);
});
