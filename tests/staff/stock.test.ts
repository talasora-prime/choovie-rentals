// What staff change by hand about copies, and that no copy is ever promised to two boxes.
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { eq } from "drizzle-orm";
import { db } from "../../src/db";
import { discCopies, discs, rentalOrderLines } from "../../src/db/schema";
import { setClockForTests } from "../../src/lib/clock";
import { packScan, shipBox } from "../../src/lib/rentals/fulfilment";
import { normalizeDiscCode } from "../../src/lib/rentals/codes";
import { addCopies, addFormat, moveCopy, readTitle, updateDisc } from "../../src/lib/staff/stock";
import { audits, boxFor, copyOf, copyStatus, deliveredBox, disc, emptyEverything, finish, lineOf, migrateTestDatabase, person, secondDatabase, tracking } from "./fixtures";

before(migrateTestDatabase);
beforeEach(async () => {
  await emptyEverything();
  setClockForTests("2027-02-01T16:00:00Z");
});
after(finish);

/** A box that is ready to pack, with one copy of "Alien" promised to it. */
async function promised(copies = 1) {
  const staff = await person("staff");
  const member = await person();
  const [alien, dune] = [await disc("Alien", { copies }), await disc("Dune")];
  const box = await boxFor(member.id, [[alien], [dune]]);
  const line = box.lines[0]!;
  const move = (to: string, copyId = line.copyId) => moveCopy(staff, { copyId, to, note: "" });
  const scan = (code: string, boxId = box.id) => packScan(staff, { boxId, code });
  return { staff, alien, dune, box, line, move, scan };
}

test("a promised copy set aside and then found good stays promised to its box", async () => {
  const { line, box, move, scan } = await promised();
  for (const away of ["damaged", "lost"]) {
    assert.match((await move(away)).message, new RegExp(`promised to box ${box.number}`));
    assert.equal(await copyStatus(line.copyId), away);
    const back = await move("available");
    assert.ok(back.ok, back.message);
    assert.equal(await copyStatus(line.copyId), "reserved");
  }
  assert.ok((await scan(line.code)).ok);
});

test("a promised copy that was retired and brought back stays promised too", async () => {
  const { line, move } = await promised();
  for (const to of ["damaged", "retired", "available"]) assert.ok((await move(to)).ok);
  assert.equal(await copyStatus(line.copyId), "reserved");
});

test("once another copy is packed instead, the first one is free again", async () => {
  const { alien, line, move, scan } = await promised(2);
  assert.ok((await move("damaged")).ok);
  assert.ok((await scan(alien.copies[1]!.code)).ok);
  assert.ok((await move("available")).ok);
  assert.equal(await copyStatus(line.copyId), "available");
});

test("a copy that is promised twice is not packed, and not freed while the other box needs it", async () => {
  const { alien, dune, box, line, scan } = await promised(2);
  // What the old mistake left behind: a second order points to the same copy.
  const other = await boxFor((await person()).id, [[alien], []]);
  const spare = other.lines[0]!;
  await db().update(rentalOrderLines).set({ copyId: line.copyId }).where(eq(rentalOrderLines.lineId, spare.lineId));
  await db().update(discCopies).set({ status: "available" }).where(eq(discCopies.id, spare.copyId));
  void dune;

  for (const [boxId, number] of [[box.id, other.number], [other.id, box.number]] as const) {
    const answer = await scan(line.code, boxId);
    assert.ok(!answer.ok);
    assert.match(answer.message, new RegExp(`also promised to box ${number}`));
  }
  assert.ok((await scan(spare.code)).ok);
  assert.equal(await copyStatus(line.copyId), "reserved");
  assert.ok((await scan(line.code, other.id)).ok);
  assert.equal((await lineOf(spare.lineId)).copyId, line.copyId);
});

test("a copy goes back to good while another one is packed instead: it ends up free or promised, never stuck", async () => {
  const second = secondDatabase();
  try {
    for (let round = 0; round < 8; round += 1) {
      const { staff, alien, line, move, scan } = await promised(2);
      assert.ok((await move("damaged")).ok);
      const [packed, moved] = await Promise.all([scan(alien.copies[1]!.code), moveCopy(staff, { copyId: line.copyId, to: "available", note: "" }, second.database)]);
      assert.ok(packed.ok, packed.message);
      assert.ok(moved.ok, moved.message);
      assert.equal(await copyStatus(line.copyId), "available");
      assert.equal(await copyStatus(alien.copies[1]!.id), "reserved");
    }
  } finally {
    await second.close();
  }
});

test("copies with a member, in a shipped box or sold are not changed by hand", async () => {
  const staff = await person("staff");
  const alien = await disc("Alien");
  const box = await deliveredBox((await person()).id, [[alien]], new Date("2027-01-20T18:00:00Z"));
  const copyId = box.lines[0]!.copyId;
  for (const to of ["available", "damaged", "lost", "retired"]) assert.match((await moveCopy(staff, { copyId, to, note: "" })).message, /Use check-in/);
  await db().update(discCopies).set({ status: "sold" }).where(eq(discCopies.id, copyId));
  assert.ok(!(await moveCopy(staff, { copyId, to: "available", note: "" })).ok);
  const free = await copyOf(alien.id);
  for (const to of ["reserved", "out", "sold", "nonsense", ""]) assert.ok(!(await moveCopy(staff, { copyId: free.id, to, note: "" })).ok, to);
  assert.ok(!(await moveCopy(staff, { copyId: "nope", to: "lost", note: "" })).ok);
  assert.equal(await copyStatus(free.id), "available");
});

test("a packed box with a copy set aside does not ship, and ships after the copy is good again", async () => {
  const { staff, box, move, scan } = await promised();
  for (const line of box.lines) assert.ok((await scan(line.code)).ok);
  assert.ok((await move("damaged")).ok);
  assert.ok(!(await shipBox(staff, { boxId: box.id, tracking: tracking() })).ok);
  assert.ok((await move("available")).ok);
  assert.ok((await shipBox(staff, { boxId: box.id, tracking: tracking() })).ok);
});

test("new copies get readable codes of their own, within limits", async () => {
  const staff = await person("staff");
  const alien = await disc("Alien", { copies: 0 });
  const added = await addCopies(staff, { discId: alien.id, count: 50 });
  assert.ok(added.ok);
  assert.equal(new Set(added.codes).size, 50);
  assert.ok(added.codes.every((code) => normalizeDiscCode(code) === code));
  for (const count of [0, -1, 1.5, 51, Number.NaN]) assert.ok(!(await addCopies(staff, { discId: alien.id, count })).ok, String(count));
  assert.equal((await readTitle(alien.slug))!.discs[0]!.copies.length, 50);
  assert.equal((await audits("copies.added")).length, 1);
});

test("formats and replacement costs: checked, written down, and the preview mark goes", async () => {
  const staff = await person("staff");
  const alien = await disc("Alien");
  const title = (await readTitle(alien.slug))!;
  await db().update(discs).set({ previewData: true }).where(eq(discs.id, alien.id));
  for (const cents of [0, -5, 1.5, 100_001, Number.NaN]) assert.ok(!(await updateDisc(staff, { discId: alien.id, replacementCents: cents, features: [] })).ok, String(cents));
  assert.ok((await updateDisc(staff, { discId: alien.id, replacementCents: 3499, features: ["Dolby Vision", "Dolby Vision", " "] })).ok);
  const saved = (await readTitle(alien.slug))!.discs[0]!;
  assert.deepEqual([saved.replacementCents, saved.features, saved.previewData], [3499, ["Dolby Vision"], false]);
  assert.ok(!(await addFormat(staff, { titleId: title.id, format: "4K UHD", replacementCents: 1999 })).ok);
  assert.ok(!(await addFormat(staff, { titleId: title.id, format: "VHS", replacementCents: 1999 })).ok);
  assert.ok((await addFormat(staff, { titleId: title.id, format: "DVD", replacementCents: 1999 })).ok);
  assert.equal((await readTitle(alien.slug))!.discs.length, 2);
});
