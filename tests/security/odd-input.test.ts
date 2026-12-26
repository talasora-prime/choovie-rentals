// Wrong, huge and foreign input for what is new since the first review: several discs at once, change of format, and the new staff actions.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, beforeEach, test } from "node:test";
import { DELETE, PATCH, POST } from "../../src/app/api/queue/route";
import { setSessionMemberForTests } from "../../src/lib/account/member";
import { queuedIds } from "../../src/lib/queue/queue";
import { copyMissing, shipWithoutDisc } from "../../src/lib/rentals/left-out";
import { declineSingleOrder, markManyDelivered } from "../../src/lib/rentals/fulfilment";
import { text } from "../../src/lib/staff/form";
import { noteOnPayment } from "../../src/lib/staff/payment-notes";
import { formatFromCookie } from "../../src/lib/queue/format-cookie";
import { boxFor, disc, emptyEverything, finish, migrateTestDatabase, person } from "../staff/fixtures";
import { fromPage } from "../support/shop";

before(migrateTestDatabase);
beforeEach(emptyEverything);
after(async () => {
  setSessionMemberForTests(undefined);
  await finish();
});

test("the queue answers every odd list with a plain no, and never touches another member's queue", async () => {
  const [ada, bey] = [await person(), await person()];
  const [heat, alien] = [(await disc("Heat")).id, (await disc("Alien")).id];
  setSessionMemberForTests(bey.id);
  await POST(fromPage("/api/queue", "POST", { discIds: [heat, alien] }));
  const theirs = await queuedIds(bey.id);
  setSessionMemberForTests(ada.id);
  const lists = [[], null, "", 5, {}, { length: 1, 0: heat }, [null], [[heat]], [heat, "x"], [`${heat}\u0000`], Array(101).fill(heat), Array(5000).fill(heat), [randomUUID()], [heat, randomUUID()]];
  for (const [name, call] of [["POST", POST], ["DELETE", DELETE], ["PATCH", PATCH]] as const) {
    for (const discIds of lists) {
      const answer = await call(fromPage("/api/queue", name, { discIds, memberId: bey.id }));
      assert.ok(answer.status < 500, `${name} ${JSON.stringify(discIds)?.slice(0, 60)}: ${answer.status}`);
    }
    for (const body of [{ discId: heat, to: alien }, { discId: heat, to: heat }, { discId: heat.toUpperCase(), to: alien }, { discId: [heat], to: [alien] }, { slug: { a: 1 }, format: ["DVD"] }, { discId: heat, place: 1e308 }, { discId: heat, place: -5 }, { slug: "\ud800", format: "DVD" }, { slug: "x".repeat(1e6), format: "DVD" }]) {
      const answer = await call(fromPage("/api/queue", name, body));
      assert.ok(answer.status < 500, `${name} ${JSON.stringify(body).slice(0, 60)}: ${answer.status}`);
    }
  }
  assert.deepEqual(await queuedIds(bey.id), theirs);
});

test("a format can only change to another format of the same title", async () => {
  const ada = await person();
  const [heat, alien] = [(await disc("Heat")).id, (await disc("Alien")).id];
  setSessionMemberForTests(ada.id);
  await POST(fromPage("/api/queue", "POST", { discIds: [heat] }));
  assert.equal((await PATCH(fromPage("/api/queue", "PATCH", { discId: heat, to: alien }))).status, 404);
  assert.deepEqual(await queuedIds(ada.id), [heat]);
});

test("the format cookie is one of four words or nothing", () => {
  for (const odd of ["", "4K", "4k; path=/", "__proto__", "constructor", "%34k", "a".repeat(5000)]) assert.equal(formatFromCookie(odd), null, odd.slice(0, 20));
  assert.equal(formatFromCookie("4k"), "4K UHD");
});

test("staff text of any kind is an answer, not a crash", async () => {
  const [staff, member] = [await person("staff"), await person()];
  const film = await disc("Heat");
  for (const typed of ["Not\u0000here", "x".repeat(100_000), "<script>alert(1)</script>", "😀".repeat(150)]) {
    const form = new FormData();
    form.set("reason", typed);
    const reason = text(form, "reason");
    const open = await boxFor((await person()).id, [[await disc("Alien"), await disc("Brazil")]], { singleRequestedAt: new Date() });
    assert.ok((await declineSingleOrder(staff, { boxId: open.id, reason })).ok, JSON.stringify(reason).slice(0, 40));
    const box = await boxFor((await person()).id, [[await disc("Alien"), await disc("Brazil")]], { status: "ready", ordersNeeded: 1 });
    const [line] = box.lines;
    assert.ok((await copyMissing(staff, { boxId: box.id, lineId: line!.lineId, code: line!.code })).ok);
    assert.ok((await shipWithoutDisc(staff, { boxId: box.id, lineId: line!.lineId, reason })).ok);
  }
  const mine = await boxFor(member.id, [[film]], { status: "ready", ordersNeeded: 1 });
  for (const id of ["", "x", "' or 1=1", randomUUID(), "\u0000"]) {
    assert.ok(!(await copyMissing(staff, { boxId: id, lineId: id, code: id })).ok);
    assert.ok(!(await copyMissing(staff, { boxId: mine.id, lineId: id, code: id })).ok);
    assert.ok(!(await shipWithoutDisc(staff, { boxId: mine.id, lineId: id, reason: "x" })).ok);
    assert.ok(!(await declineSingleOrder(staff, { boxId: id, reason: "x" })).ok);
    assert.ok(!(await noteOnPayment(staff, { paymentId: id, note: "x" })).ok);
    assert.equal((await markManyDelivered(staff, { boxIds: [id, id], day: id })).done, 0);
  }
  for (const day of ["2027-02-30", "0000-00-00", "9999-99-99", "2027-13-01"]) assert.equal((await markManyDelivered(staff, { boxIds: [mine.id], day })).done, 0);
});
