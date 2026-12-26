import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { and, eq } from "drizzle-orm";
import { db } from "../../src/db";
import { discCopies, discIssues, rentalOrders, titles } from "../../src/db/schema";
import { setClockForTests } from "../../src/lib/clock";
import { acceptSingleOrder, checkInDisc, correctTracking, finishWithoutReplacements, markDelivered, normalizeTracking, packScan, reportIssue, returnScanned, shipBox, unpackBox } from "../../src/lib/rentals/fulfilment";
import { readBox as readBoxPage, readToday } from "../../src/lib/staff/boxes";
import { audits, boxFor, copyOf, copyStatus, deliveredBox, disc, emptyEverything, feesOf, finish, lineOf, mailsOf, migrateTestDatabase, person, readBox, secondDatabase, tracking } from "./fixtures";

before(migrateTestDatabase);
beforeEach(async () => {
  await emptyEverything();
  setClockForTests("2027-02-01T16:00:00Z");
});
after(finish);

async function readyBox(copies = 1) {
  const [staff, member] = [await person("staff"), await person()];
  const [a, b] = [await disc("Alien", { copies }), await disc("Brazil", { copies })];
  const box = await boxFor(member.id, [[a], [b]]);
  return { staff, member, a, b, box, scan: (code: string) => packScan(staff, { boxId: box.id, code }) };
}

async function packedBox() {
  const all = await readyBox();
  for (const line of all.box.lines) assert.ok((await all.scan(line.code)).ok);
  return all;
}

test("packing needs every disc, and a repeated scan changes nothing", async () => {
  const { box, scan } = await readyBox();
  const first = await scan(` ${box.lines[0]!.code.toLowerCase()} `);
  assert.ok(first.ok);
  assert.deepEqual([first.packed, first.total, first.complete], [1, 2, false]);
  const again = await scan(box.lines[0]!.code);
  assert.ok(again.ok && again.repeat && again.packed === 1);
  assert.equal((await readBox(box.id)).status, "ready");
  const last = await scan(box.lines[1]!.code);
  assert.ok(last.ok && last.complete);
  const packed = await readBox(box.id);
  assert.equal(packed.status, "packed");
  assert.ok(packed.packedAt);
  assert.ok((await scan(box.lines[1]!.code)).ok);
  assert.equal((await audits("box.disc_packed")).length, 2);
  assert.equal((await audits("box.packed")).length, 1);
});

test("another copy of the same disc is swapped in and the first one goes back on the shelf", async () => {
  const { a, box, scan } = await readyBox(2);
  const spare = a.copies[1]!;
  const result = await scan(spare.code);
  assert.ok(result.ok);
  assert.match(result.message, new RegExp(`Swapped in for ${box.lines[0]!.code}\\. That copy counts as on the shelf again\\. Is it missing or damaged\\?`));
  assert.equal((await lineOf(box.lines[0]!.lineId)).copyId, spare.id);
  assert.equal(await copyStatus(spare.id), "reserved");
  assert.equal(await copyStatus(box.lines[0]!.copyId), "available");
  // The first copy is free again, but its place in the box is taken.
  const both = await scan(box.lines[0]!.code);
  assert.ok(!both.ok);
  assert.match(both.message, /already packed/);
});

test("wrong discs, unknown codes and copies that are not free are refused", async () => {
  const { member, box, scan } = await readyBox();
  const other = await disc("Casablanca", { copies: 2 });
  const refuse = async (code: string, why: RegExp) => {
    const answer = await scan(code);
    assert.ok(!answer.ok, code);
    assert.match(answer.message, why);
  };
  await refuse(other.copies[0]!.code, /Wrong disc/);
  await refuse("hello", /not a disc code/);
  await refuse("CH-ZZZZZ", /not in the system/);
  const elsewhere = await boxFor(member.id, [[other], [await disc("Dune")]]);
  await refuse(elsewhere.lines[0]!.code, new RegExp(`belongs to box ${elsewhere.number}`));
  for (const status of ["out", "damaged", "lost", "sold", "retired"] as const) {
    const copy = await copyOf(box.lines[0] ? (await db().select({ d: discCopies.discId }).from(discCopies).where(eq(discCopies.id, box.lines[0].copyId)))[0]!.d : "");
    await db().update(discCopies).set({ status }).where(eq(discCopies.id, copy.id));
    await refuse(copy.code, /is (out|marked as damaged|marked as lost|retired)|was sold/);
  }
  assert.equal((await readBox(box.id)).status, "ready");
  assert.equal((await lineOf(box.lines[0]!.lineId)).packedAt, null);
});

test("a scanned disc of a show is named with its season and disc", async () => {
  const { box, a, scan } = await readyBox();
  await db().update(titles).set({ kind: "show", seasonNumber: 2, discNumber: 3 }).where(eq(titles.id, a.titleId));
  const answer = await scan(box.lines[0]!.code);
  assert.match(answer.message, /^Alien, Season 2, disc 3 \(4K UHD\) packed, 1 of 2\./);
});

test("staff see what the member wrote at checkout", async () => {
  const { box } = await readyBox();
  await db().update(rentalOrders).set({ billing: { orderNotes: "The bell is broken" } }).where(and(eq(rentalOrders.boxId, box.id), eq(rentalOrders.slot, 2)));
  assert.deepEqual((await readBoxPage(box.number))!.orders.map((order) => order.note), ["", "The bell is broken"]);
});

test("Today asks to check a shipped box at USPS from the second day, until it is delivered", async () => {
  const { staff, box } = await packedBox();
  assert.ok((await shipBox(staff, { boxId: box.id, tracking: tracking() })).ok);
  const arriving = async () => (await readToday()).arriving;
  assert.equal(await arriving(), 0);
  setClockForTests("2027-02-03T14:00:00Z");
  assert.equal(await arriving(), 1);
  assert.ok((await markDelivered(staff, { boxId: box.id })).ok);
  assert.equal(await arriving(), 0);
});

test("a disc the member reported is not put back on the shelf without a word", async () => {
  const [staff, member] = [await person("staff"), await person()];
  const box = await deliveredBox(member.id, [[await disc("Alien")], [await disc("Brazil")]], new Date("2027-01-25T18:00:00Z"));
  await reportIssue(staff, { boxId: box.id, lineId: box.lines[0]!.lineId, note: "Freezes at minute 40" });
  const reported = await checkInDisc(staff, { code: box.lines[0]!.code, condition: "ok" });
  assert.match(reported.message, /The member reported it as damaged: "Freezes at minute 40"\. Play it before it goes out again\. 1 still out/);
  assert.doesNotMatch((await checkInDisc(staff, { code: box.lines[1]!.code, condition: "ok" })).message, /reported/);
});

test("a reserved copy found broken on the shelf cannot be packed, a spare can", async () => {
  const { a, box, scan } = await readyBox(2);
  await db().update(discCopies).set({ status: "damaged" }).where(eq(discCopies.id, box.lines[0]!.copyId));
  const broken = await scan(box.lines[0]!.code);
  assert.ok(!broken.ok);
  assert.match(broken.message, /marked as damaged/);
  assert.ok((await scan(a.copies[1]!.code)).ok);
  assert.equal(await copyStatus(box.lines[0]!.copyId), "damaged");
});

test("two staff scan the same spare copy for two boxes at the same moment: one gets it", async () => {
  const second = secondDatabase();
  try {
    const [staff, one, two] = [await person("staff"), await person(), await person()];
    const film = await disc("Heat", { copies: 3 });
    const [x, y] = [await disc("Xanadu", { copies: 2 }), await disc("Yojimbo", { copies: 2 })];
    const boxOne = await boxFor(one.id, [[film], [x]]);
    const boxTwo = await boxFor(two.id, [[film], [y]]);
    const spare = film.copies[2]!;
    const answers = await Promise.all([packScan(staff, { boxId: boxOne.id, code: spare.code }), packScan(staff, { boxId: boxTwo.id, code: spare.code }, second.database)]);
    assert.equal(answers.filter((answer) => answer.ok).length, 1);
    const refused = answers.find((answer) => !answer.ok)!;
    assert.match(refused.message, /belongs to box/);
    const holders = (await Promise.all([boxOne, boxTwo].map((box) => lineOf(box.lines[0]!.lineId)))).filter((line) => line.copyId === spare.id);
    assert.equal(holders.length, 1);
  } finally {
    await second.close();
  }
});

test("two staff scan the last disc of one box at the same moment: packed once", async () => {
  const second = secondDatabase();
  try {
    const { staff, box, scan } = await readyBox();
    await scan(box.lines[0]!.code);
    const answers = await Promise.all([scan(box.lines[1]!.code), packScan(staff, { boxId: box.id, code: box.lines[1]!.code }, second.database)]);
    assert.ok(answers.every((answer) => answer.ok));
    assert.equal(answers.filter((answer) => answer.ok && answer.repeat).length, 1);
    assert.equal((await audits("box.packed")).length, 1);
  } finally {
    await second.close();
  }
});

test("unpacking starts over", async () => {
  const { staff, box, scan } = await packedBox();
  assert.ok((await unpackBox(staff, box.id)).ok);
  assert.equal((await readBox(box.id)).status, "ready");
  assert.equal((await lineOf(box.lines[0]!.lineId)).packedAt, null);
  assert.equal(await copyStatus(box.lines[0]!.copyId), "reserved");
  assert.ok((await scan(box.lines[0]!.code)).ok);
});

test("tracking numbers: USPS shapes only, with or without the ZIP code of a label scanner", () => {
  const number = "9400100000000000000001";
  assert.equal(normalizeTracking("9400 1000 0000 0000 0000 01"), number);
  assert.equal(normalizeTracking(`42053202${number}`), number);
  assert.equal(normalizeTracking(`420532021234${number}`), number);
  for (const bad of ["", "CH-7K3QF", "1Z999AA10123456784", "940010000000", "1234567890123456789012", `${number}1`]) assert.equal(normalizeTracking(bad), null, bad);
});

test("shipping needs a packed box and a real number, and sends one email", async () => {
  const { staff, member, box } = await packedBox();
  const bad = await shipBox(staff, { boxId: box.id, tracking: "12345" });
  assert.ok(!bad.ok);
  const number = tracking();
  assert.ok((await shipBox(staff, { boxId: box.id, tracking: number })).ok);
  const again = await shipBox(staff, { boxId: box.id, tracking: number });
  assert.ok(again.ok && again.repeat);
  assert.ok(!(await shipBox(staff, { boxId: box.id, tracking: tracking() })).ok);
  const shipped = await readBox(box.id);
  assert.equal(shipped.status, "shipped");
  assert.equal(shipped.trackingNumber, number);
  for (const line of box.lines) assert.equal(await copyStatus(line.copyId), "out");
  const mails = await mailsOf(member.id, "box_shipped");
  assert.equal(mails.length, 1);
  assert.deepEqual(mails[0]!.data, { boxNumber: box.number, trackingNumber: number, service: "ground", discs: [{ name: "Alien", format: "4K UHD" }, { name: "Brazil", format: "4K UHD" }], hasWindow: true });
  const other = await boxFor(member.id, [[await disc("E.T.")], [await disc("Fargo")]]);
  for (const line of other.lines) await packScan(staff, { boxId: other.id, code: line.code });
  const reused = await shipBox(staff, { boxId: other.id, tracking: number });
  assert.ok(!reused.ok);
  assert.match(reused.message, /already has this tracking number/);
  const unpacked = await boxFor(member.id, [[await disc("Gattaca")], [await disc("Hook")]]);
  assert.match((await shipBox(staff, { boxId: unpacked.id, tracking: tracking() })).message, /Pack box/);
});

test("two ship clicks at the same moment ship once", async () => {
  const second = secondDatabase();
  try {
    const { staff, member, box } = await packedBox();
    const number = tracking();
    const answers = await Promise.all([shipBox(staff, { boxId: box.id, tracking: number }), shipBox(staff, { boxId: box.id, tracking: number }, second.database)]);
    assert.ok(answers.every((answer) => answer.ok));
    assert.equal(answers.filter((answer) => answer.ok && answer.repeat).length, 1);
    assert.equal((await mailsOf(member.id, "box_shipped")).length, 1);
    assert.equal((await audits("box.shipped")).length, 1);
  } finally {
    await second.close();
  }
});

test("a box past its return date pauses shipping until USPS scans it, or staff write a reason", async () => {
  const { staff, member, box } = await packedBox();
  const late = await deliveredBox(member.id, [[await disc("Late")], [await disc("Later")]], new Date("2027-01-10T18:00:00Z"));
  const refused = await shipBox(staff, { boxId: box.id, tracking: tracking() });
  assert.ok(!refused.ok && refused.paused);
  assert.equal((await readBox(box.id)).status, "packed");
  assert.ok((await returnScanned(staff, { boxId: late.id })).ok);
  assert.ok((await shipBox(staff, { boxId: box.id, tracking: tracking() })).ok);
});

test("overruling the pause is written down", async () => {
  const { staff, member, box } = await packedBox();
  await deliveredBox(member.id, [[await disc("Late")], [await disc("Later")]], new Date("2027-01-10T18:00:00Z"));
  assert.ok((await shipBox(staff, { boxId: box.id, tracking: tracking(), overruleReason: "Lost return, agreed by email" })).ok);
  const [entry] = await audits("box.shipped");
  assert.equal(entry!.actorId, staff.id);
  assert.equal((entry!.data as Record<string, unknown>).pauseOverruled, "Lost return, agreed by email");
});

test("a tracking number can be corrected without a second email", async () => {
  const { staff, member, box } = await packedBox();
  await shipBox(staff, { boxId: box.id, tracking: tracking() });
  const right = tracking();
  assert.ok((await correctTracking(staff, { boxId: box.id, tracking: right })).ok);
  assert.equal((await readBox(box.id)).trackingNumber, right);
  assert.equal((await mailsOf(member.id, "box_shipped")).length, 1);
});

test("a single order ships alone only when the member asked", async () => {
  const [staff, member] = [await person("staff"), await person()];
  const box = await boxFor(member.id, [[await disc("Solo")]]);
  assert.ok(!(await acceptSingleOrder(staff, { boxId: box.id })).ok);
  const asked = await acceptSingleOrder(staff, { boxId: box.id, note: "Asked by email on January 30" });
  assert.ok(asked.ok);
  const again = await acceptSingleOrder(staff, { boxId: box.id });
  assert.ok(again.ok && again.repeat);
  const ready = await readBox(box.id);
  assert.deepEqual([ready.status, ready.shipSingle], ["ready", true]);
  assert.equal((await mailsOf(member.id, "order_preparing")).length, 1);
  const packed = await packScan(staff, { boxId: box.id, code: box.lines[0]!.code });
  assert.ok(packed.ok && packed.complete);
});

test("the delivery day can be in the past, but not before shipping or in the future", async () => {
  const { staff, box } = await packedBox();
  await shipBox(staff, { boxId: box.id, tracking: tracking() });
  setClockForTests("2027-02-08T16:00:00Z");
  for (const day of ["2027-01-31", "2027-02-09", "2027-02-31", "soon"]) assert.ok(!(await markDelivered(staff, { boxId: box.id, day })).ok, day);
  const done = await markDelivered(staff, { boxId: box.id, day: "2027-02-04" });
  assert.ok(done.ok);
  assert.match(done.message, /Feb 25, 2027/);
  assert.equal((await readBox(box.id)).deliveredAt!.toISOString(), "2027-02-04T18:00:00.000Z");
  const again = await markDelivered(staff, { boxId: box.id });
  assert.ok(again.ok && again.repeat);
});

test("discs are checked in one by one, the last one closes the box and sends one email", async () => {
  const [staff, member] = [await person("staff"), await person()];
  const box = await deliveredBox(member.id, [[await disc("Alien")], [await disc("Brazil")]], new Date("2027-01-28T18:00:00Z"));
  const first = await checkInDisc(staff, { code: box.lines[0]!.code, condition: "ok" });
  assert.ok(first.ok);
  assert.deepEqual([first.boxNumber, first.left, first.closed], [box.number, 1, false]);
  const half = await readBox(box.id);
  assert.equal(half.status, "returning");
  assert.ok(half.returnScannedAt, "a package in our hands was scanned");
  assert.equal(await copyStatus(box.lines[0]!.copyId), "available");
  const again = await checkInDisc(staff, { code: box.lines[0]!.code, condition: "damaged" });
  assert.ok(again.ok && again.repeat);
  assert.equal(await copyStatus(box.lines[0]!.copyId), "available");
  const last = await checkInDisc(staff, { code: box.lines[1]!.code, condition: "ok" });
  assert.ok(last.ok && last.closed);
  const closed = await readBox(box.id);
  assert.equal(closed.status, "closed");
  assert.ok(closed.closedAt);
  assert.equal((await mailsOf(member.id, "items_returned")).length, 1);
  const afterClose = await checkInDisc(staff, { code: box.lines[1]!.code, condition: "ok" });
  assert.ok(afterClose.ok && afterClose.repeat);
  assert.equal((await feesOf(member.id)).length, 0);
});

test("two check-ins of the same disc at the same moment count once", async () => {
  const second = secondDatabase();
  try {
    const [staff, member] = [await person("staff"), await person()];
    const box = await deliveredBox(member.id, [[await disc("Alien")]], new Date("2027-01-28T18:00:00Z"));
    const answers = await Promise.all([checkInDisc(staff, { code: box.lines[0]!.code, condition: "ok" }), checkInDisc(staff, { code: box.lines[0]!.code, condition: "damaged" }, second.database)]);
    assert.ok(answers.every((answer) => answer.ok));
    assert.equal(answers.filter((answer) => answer.ok && answer.repeat).length, 1);
    assert.equal((await audits("disc.checked_in")).length, 1);
    assert.equal((await audits("box.closed")).length, 1);
    assert.equal((await mailsOf(member.id, "items_returned")).length, 1);
  } finally {
    await second.close();
  }
});

test("discs that never left, and discs still in the building, cannot be checked in", async () => {
  const { staff, box } = await readyBox();
  assert.match((await checkInDisc(staff, { code: box.lines[0]!.code, condition: "ok" })).message, /has not shipped/);
  const shelf = await disc("Shelf");
  assert.match((await checkInDisc(staff, { code: shelf.copies[0]!.code, condition: "ok" })).message, /not been sent/);
});

test("new damage proposes a fee for staff, reported damage is free", async () => {
  const [staff, member] = [await person("staff"), await person()];
  const box = await deliveredBox(member.id, [[await disc("Scratched", { cost: 1999 })], [await disc("Told us")]], new Date("2027-01-28T18:00:00Z"));
  assert.ok((await reportIssue(staff, { boxId: box.id, lineId: box.lines[1]!.lineId, note: "Skips at 40 minutes" })).ok);
  const fresh = await checkInDisc(staff, { code: box.lines[0]!.code, condition: "damaged" });
  assert.ok(fresh.ok && fresh.damageFee);
  const reported = await checkInDisc(staff, { code: box.lines[1]!.code, condition: "damaged" });
  assert.ok(reported.ok && !reported.damageFee);
  assert.equal((await lineOf(box.lines[1]!.lineId)).condition, "damaged_reported");
  const all = await feesOf(member.id);
  assert.equal(all.length, 1);
  assert.deepEqual([all[0]!.kind, all[0]!.status, all[0]!.amountCents], ["damage", "pending", 1999]);
  assert.equal((await mailsOf(member.id, "damage_notice")).length, 0);
});

test("a disc lost in the mail closes the box without a scan, a fee or a thank-you", async () => {
  const [staff, member] = [await person("staff"), await person()];
  const box = await deliveredBox(member.id, [[await disc("Gone")]], new Date("2027-01-28T18:00:00Z"));
  const gone = await checkInDisc(staff, { code: box.lines[0]!.code, condition: "lost" });
  assert.ok(gone.ok && gone.closed);
  assert.equal(await copyStatus(box.lines[0]!.copyId), "lost");
  assert.equal((await readBox(box.id)).returnScannedAt, null);
  assert.equal((await mailsOf(member.id)).length, 0);
  assert.equal((await feesOf(member.id)).length, 0);
});

test("a free replacement travels in the next box and must come back too", async () => {
  const [staff, member] = [await person("staff"), await person()];
  const film = await disc("Metropolis", { copies: 2 });
  const old = await deliveredBox(member.id, [[film]], new Date("2027-01-28T18:00:00Z"));
  await reportIssue(staff, { boxId: old.id, lineId: old.lines[0]!.lineId, note: "Cracked" });
  await checkInDisc(staff, { code: old.lines[0]!.code, condition: "damaged" });

  const next = await boxFor(member.id, [[await disc("Nosferatu")], [await disc("Orlacs Hands")]]);
  for (const line of next.lines) {
    const answer = await packScan(staff, { boxId: next.id, code: line.code });
    assert.ok(answer.ok && !answer.complete && answer.total === 3);
  }
  assert.equal((await readBox(next.id)).status, "ready", "the replacement is still missing");
  const spare = film.copies.find((copy) => copy.id !== old.lines[0]!.copyId)!;
  const packed = await packScan(staff, { boxId: next.id, code: spare.code });
  assert.ok(packed.ok && packed.complete);
  assert.match(packed.message, /Free replacement/);
  const again = await packScan(staff, { boxId: next.id, code: spare.code });
  assert.ok(again.ok && again.repeat);

  await shipBox(staff, { boxId: next.id, tracking: tracking() });
  assert.equal(await copyStatus(spare.id), "out");
  const [mail] = await mailsOf(member.id, "box_shipped");
  assert.equal((mail!.data as { discs: unknown[] }).discs.length, 3);
  await markDelivered(staff, { boxId: next.id });
  for (const line of next.lines) await checkInDisc(staff, { code: line.code, condition: "ok" });
  assert.equal((await readBox(next.id)).status, "returning");
  const last = await checkInDisc(staff, { code: spare.code, condition: "ok" });
  assert.ok(last.ok && last.closed);
  const [issue] = await db().select().from(discIssues);
  assert.equal(issue!.status, "closed");
  assert.equal(await copyStatus(spare.id), "available");
});

test("a replacement that cannot be found waits for a later box, and unpacking puts it back", async () => {
  const [staff, member] = [await person("staff"), await person()];
  const film = await disc("Metropolis", { copies: 2 });
  const old = await deliveredBox(member.id, [[film]], new Date("2027-01-28T18:00:00Z"));
  await reportIssue(staff, { boxId: old.id, lineId: old.lines[0]!.lineId, note: "" });
  const next = await boxFor(member.id, [[await disc("Nosferatu")], [await disc("Orlacs Hands")]]);
  assert.ok(!(await finishWithoutReplacements(staff, next.id)).ok, "ordered discs first");
  for (const line of next.lines) await packScan(staff, { boxId: next.id, code: line.code });
  const spare = film.copies.find((copy) => copy.id !== old.lines[0]!.copyId)!;
  await packScan(staff, { boxId: next.id, code: spare.code });
  assert.ok((await unpackBox(staff, next.id)).ok);
  assert.equal(await copyStatus(spare.id), "available");
  for (const line of next.lines) await packScan(staff, { boxId: next.id, code: line.code });
  assert.ok((await finishWithoutReplacements(staff, next.id)).ok);
  assert.equal((await readBox(next.id)).status, "packed");
  const [issue] = await db().select().from(discIssues);
  assert.deepEqual([issue!.status, issue!.replacementBoxId], ["open", null]);
});

test("a disc marked damaged after packing stops the shipment", async () => {
  const { staff, box } = await packedBox();
  await db().update(discCopies).set({ status: "damaged" }).where(eq(discCopies.id, box.lines[0]!.copyId));
  assert.match((await shipBox(staff, { boxId: box.id, tracking: tracking() })).message, /no longer good to ship/);
});

test("ids that are not ids get a plain answer", async () => {
  const staff = await person("staff");
  for (const boxId of ["", "nope", "00000000-0000-4000-8000-000000000000"]) {
    assert.ok(!(await packScan(staff, { boxId, code: "CH-7K3QF" })).ok);
    assert.ok(!(await acceptSingleOrder(staff, { boxId })).ok);
    assert.ok(!(await shipBox(staff, { boxId, tracking: tracking() })).ok);
  }
});
