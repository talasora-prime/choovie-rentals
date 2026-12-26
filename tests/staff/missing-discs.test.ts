// A box that came back without some of its discs: the days count on for each disc that is still out, and nobody pays without a person's yes.
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { eq } from "drizzle-orm";
import { boxWords } from "../../src/components/account/box-words";
import { db } from "../../src/db";
import { discIssues, emailOutbox, rentalOrderLines } from "../../src/db/schema";
import { setClockForTests, shopDayAfter } from "../../src/lib/clock";
import { renderEmail } from "../../src/lib/mail/render";
import { approveFee, waiveFee } from "../../src/lib/rentals/fees";
import { chargeMissingDiscs, checkInDisc, markDelivered, packScan, recordNewLabel, returnScanned, shipBox } from "../../src/lib/rentals/fulfilment";
import { runDaily, type DailyCounts } from "../../src/lib/rentals/jobs";
import { readRentalState } from "../../src/lib/rentals/state";
import { boxesWithMissingDiscs, countBoxes, listBoxes, readToday } from "../../src/lib/staff/boxes";
import { pausedForReturns } from "../../src/lib/staff/members";
import { audits, boxFor, copyStatus, deliveredBox, disc, emptyEverything, feesOf, finish, lineOf, mailsOf, migrateTestDatabase, paymentsOf, person, readBox, tracking } from "./fixtures";
import { usePreviewGateway } from "../support/fake-cards";

before(migrateTestDatabase);
beforeEach(async () => {
  usePreviewGateway();
  await emptyEverything();
  setClockForTests("2027-02-01T16:00:00Z");
});
after(finish);

const DELIVERED = new Date("2027-02-10T18:00:00Z");
const at = (day: number, hour = 16) => setClockForTests(`${shopDayAfter(DELIVERED, day)}T${hour}:00:00Z`);
async function runOnDay(day: number): Promise<DailyCounts> {
  at(day);
  const run = await runDaily();
  assert.ok(run.ran);
  assert.equal(run.result.errors, 0);
  return run.result;
}
const kinds = async (memberId: string) => (await mailsOf(memberId)).map((mail) => mail.kind);
const twelve = (from: number) => Promise.all(Array.from({ length: 6 }, (_, i) => disc(`Film ${String.fromCharCode(65 + from + i)}`, { cost: 1000 + (from + i) * 100 })));

/** Twelve discs, delivered on day 0. */
async function fullBox() {
  const [staff, member] = [await person("staff"), await person()];
  const box = await deliveredBox(member.id, [await twelve(0), await twelve(6)], DELIVERED);
  const last = box.lines.at(-1)!;
  const checkIn = async (codes: string[]) => {
    for (const code of codes) assert.ok((await checkInDisc(staff, { code, condition: "ok" })).ok);
  };
  return { staff, member, box, last, checkIn, eleven: box.lines.slice(0, -1).map((line) => line.code) };
}
const words = async (memberId: string) => boxWords((await readRentalState(memberId)).live[0]!);

test("1 of 12 discs still out, day by day: 16 reminder, 21 quiet, 22 overdue, 28 no label fee, 60 to decide, and nothing charged by itself", async () => {
  const { staff, member, box, last, checkIn, eleven } = await fullBox();
  at(10);
  await checkIn(eleven);
  assert.equal((await readBox(box.id)).status, "returning");
  assert.match((await words(member.id)).label, /^1 disc still out$/);
  await runOnDay(15);
  assert.deepEqual(await kinds(member.id), []);

  assert.equal((await runOnDay(16)).reminders, 1);
  const [reminder] = await mailsOf(member.id);
  assert.deepEqual([reminder!.kind, reminder!.data], ["return_reminder", { boxNumber: box.number, dueDay: "2027-03-03", missing: [{ name: "Film L", format: "4K UHD" }] }]);
  const read = renderEmail("return_reminder", reminder!.data as Record<string, unknown>);
  assert.match(read.subject, /1 disc is still out, return by March 3, 2027/);
  assert.match(read.text, /Film L \(4K UHD\)/);
  assert.doesNotMatch(read.text, /Film K|\$7/);

  const quiet = await runOnDay(21);
  assert.deepEqual([quiet.reminders, quiet.overdue], [0, 0]);
  assert.equal((await readRentalState(member.id)).shippingPaused, false);

  assert.equal((await runOnDay(22)).overdue, 1);
  const overdue = renderEmail("return_overdue", (await mailsOf(member.id, "return_overdue"))[0]!.data as Record<string, unknown>).text;
  assert.match(overdue, /Film L \(4K UHD\)/);
  assert.doesNotMatch(overdue, /\$7|new return label and charge/);
  assert.equal((await readRentalState(member.id)).shippingPaused, true);
  assert.deepEqual((await pausedForReturns()).get(member.id), [box.number]);
  const view = await words(member.id);
  assert.match(view.text, /without Film L\. The return date was March 3, 2027/);
  assert.doesNotMatch(view.text, /USPS has your return/);

  for (const day of [28, 29, 45, 59]) {
    const run = await runOnDay(day);
    assert.deepEqual([run.labelFees, run.charged, run.toDecide, run.overdue], [0, 0, 0, 0], `day ${day}`);
  }
  assert.deepEqual(await feesOf(member.id), [], "no label fee for a disc that was missing");

  assert.equal((await runOnDay(60)).toDecide, 1);
  const [fee, ...more] = await feesOf(member.id);
  assert.equal(more.length, 0);
  assert.deepEqual([fee!.kind, fee!.status, fee!.amountCents, fee!.reason], ["replacement", "pending", 2100, "Missing from the return: Film L (4K UHD)"]);
  assert.equal((await readToday()).pendingFees, 1);
  for (const day of [61, 62, 90]) assert.equal((await runOnDay(day)).charged, 0);
  assert.deepEqual(await kinds(member.id), ["return_reminder", "return_overdue"], "no notice before staff decide");
  assert.deepEqual(await paymentsOf(member.id), []);
  assert.match((await words(member.id)).text, /may charge the replacement cost\. We email you before any charge/);

  assert.ok(!(await approveFee(staff, { feeId: fee!.id, amountCents: 2101 })).ok, "never more than the replacement cost");
  assert.ok((await approveFee(staff, { feeId: fee!.id, amountCents: 1500 })).ok);
  const [notice] = await mailsOf(member.id, "purchase_notice");
  assert.match(renderEmail("purchase_notice", notice!.data as Record<string, unknown>).text, /Film L \(4K UHD\), \$15\.00/);
  assert.deepEqual(await paymentsOf(member.id), []);
  await runOnDay(90);
  assert.deepEqual(await paymentsOf(member.id), []);
  assert.equal((await runOnDay(92)).charged, 1);
  assert.deepEqual((await paymentsOf(member.id)).map((row) => row.amountCents), [1500]);
  assert.equal((await lineOf(last.lineId)).condition, "purchased");
  assert.equal(await copyStatus(last.copyId), "sold");
  assert.equal((await readBox(box.id)).status, "closed");
});

test("a whole box on its way back is under Coming back, not under Discs missing, and leaves it with the first check-in", async () => {
  const { staff, box, checkIn, eleven } = await fullBox();
  at(10);
  assert.ok((await returnScanned(staff, { boxId: box.id })).ok);
  const lists = async () => {
    const [count, today] = [await countBoxes(), await readToday()];
    assert.deepEqual([today.returning, today.missing], [count.returning, count.missing]);
    return [(await listBoxes("returning", "", 1)).rows.map((row) => row.number), (await listBoxes("missing", "", 1)).rows.map((row) => row.number)];
  };
  assert.deepEqual(await lists(), [[box.number], []]);
  at(60);
  assert.equal((await readToday()).lostReturns, 1);
  at(11);
  await checkIn(eleven);
  assert.deepEqual(await lists(), [[], [box.number]]);
});

test("Today names the missing discs and their codes until the last one is back", async () => {
  const { member, box, last, checkIn, eleven } = await fullBox();
  at(10);
  await checkIn(eleven.slice(0, 10));
  const rows = await boxesWithMissingDiscs();
  assert.deepEqual(rows.map((row) => [row.number, row.member, row.discs.map((one) => [one.name, one.code])]), [[box.number, member.name, [["Film K", eleven[10]], ["Film L", last.code]]]]);
  const today = await readToday();
  assert.deepEqual([today.missing, today.returning, today.overdue, today.lostReturns], [1, 0, 0, 0]);
  assert.deepEqual((await listBoxes("missing", "", 1)).rows.map((row) => row.number), [box.number]);
  at(22);
  assert.equal((await countBoxes()).overdue, 1);
  at(60);
  assert.deepEqual([(await readToday()).lostReturns, (await readToday()).missing], [0, 1]);
  await checkIn([eleven[10]!, last.code]);
  assert.deepEqual(await boxesWithMissingDiscs(), []);
  assert.equal((await readBox(box.id)).status, "closed");
});

test("the whole box was late already: the missing disc gets its own email on the day after the check-in, and no second $7.00", async () => {
  const { staff, member, checkIn, eleven } = await fullBox();
  for (const day of [16, 22, 28, 29]) await runOnDay(day);
  at(30, 14);
  await checkIn(eleven);
  const same = await runOnDay(30);
  assert.equal(same.overdue, 0, "staff may still be scanning");
  assert.equal((await runOnDay(31)).overdue, 1);
  assert.equal((await runOnDay(32)).overdue, 0);
  assert.deepEqual(await kinds(member.id), ["return_reminder", "return_overdue", "label_fee_notice", "return_overdue"]);
  await runOnDay(59);
  assert.deepEqual((await feesOf(member.id)).map((fee) => [fee.kind, fee.status]), [["label", "charged"]]);
  await runOnDay(60);
  const fee = (await feesOf(member.id)).find((one) => one.kind === "replacement")!;
  assert.equal(fee.status, "pending");
  assert.match(((await waiveFee(staff, { feeId: fee.id, reason: "Our mistake" })) as { message: string }).message, /Mark it as lost/);
  await runOnDay(61);
  assert.equal((await feesOf(member.id)).find((one) => one.kind === "replacement")!.status, "waived", "what staff waived stays waived");
  assert.deepEqual((await paymentsOf(member.id)).map((row) => row.amountCents), [700]);
});

test("a box that arrives on day 59 or later: the member hears about the missing disc first, a day before anything is to decide", async () => {
  const { member, checkIn, eleven } = await fullBox();
  for (const day of [16, 22, 28, 29]) await runOnDay(day);
  at(59);
  await checkIn(eleven);
  const first = await runOnDay(60);
  assert.deepEqual([first.overdue, first.toDecide], [1, 0]);
  assert.equal((await runOnDay(61)).toDecide, 1);
  assert.equal((await feesOf(member.id)).filter((fee) => fee.status === "pending").length, 1);
});

test("the day 60 notice went out for the whole box, then 11 discs arrive: the old notice never charges the twelfth", async () => {
  const { staff, member, last, checkIn, eleven } = await fullBox();
  for (const day of [16, 22]) await runOnDay(day);
  assert.equal((await runOnDay(60)).purchases, 1);
  await checkIn(eleven);
  assert.ok((await feesOf(member.id)).every((fee) => fee.status === "waived"));
  await runOnDay(61);
  assert.equal((await runOnDay(62)).toDecide, 1);
  const pending = (await feesOf(member.id)).filter((fee) => fee.status === "pending");
  assert.deepEqual(pending.map((fee) => fee.reason), ["Missing from the return: Film L (4K UHD)"]);
  await runOnDay(70);
  assert.deepEqual(await paymentsOf(member.id), []);
  assert.ok((await approveFee(staff, { feeId: pending[0]!.id, amountCents: 2100 })).ok);
  assert.equal((await mailsOf(member.id, "purchase_notice")).length, 2, "a new notice, not the one of day 60");
  assert.equal((await runOnDay(70)).charged, 0, "24 hours count from the new notice");
  await runOnDay(71);
  await runOnDay(72);
  assert.deepEqual((await paymentsOf(member.id)).map((row) => row.amountCents), [2100]);
  assert.equal(await copyStatus(last.copyId), "sold");
});

test("a second package that USPS scanned stops the clock, and what is missing from that one starts it again", async () => {
  const { staff, member, box, last, checkIn, eleven } = await fullBox();
  at(20);
  await checkIn(eleven.slice(0, 9));
  at(25);
  assert.equal((await readRentalState(member.id)).shippingPaused, true);
  assert.ok(!(await returnScanned(staff, { boxId: box.id, day: shopDayAfter(DELIVERED, 19) })).ok, "not before the first package");
  assert.ok((await returnScanned(staff, { boxId: box.id, day: shopDayAfter(DELIVERED, 20) })).ok, "the same day is fine");
  assert.ok(((await returnScanned(staff, { boxId: box.id })) as { repeat?: boolean }).repeat);
  assert.equal((await readRentalState(member.id)).shippingPaused, false);
  assert.equal((await words(member.id)).label, "Coming back");
  assert.equal((await runOnDay(26)).overdue, 0);
  assert.ok(!(await chargeMissingDiscs(staff, box.id)).ok, "too early");

  at(27);
  await checkIn(eleven.slice(9));
  assert.equal((await readRentalState(member.id)).shippingPaused, true);
  assert.equal((await runOnDay(28)).overdue, 1);
  assert.deepEqual((await mailsOf(member.id, "return_overdue"))[0]!.data, { boxNumber: box.number, dueDay: "2027-03-03", missing: [{ name: "Film L", format: "4K UHD" }] });
  assert.ok((await checkInDisc(staff, { code: last.code, condition: "lost" })).ok);
  assert.equal((await readBox(box.id)).status, "closed");
  for (const day of [60, 61, 62]) await runOnDay(day);
  assert.deepEqual([await feesOf(member.id), await paymentsOf(member.id)], [[], []], "a lost disc costs nothing");
});

test("staff send another label for the rest, and the button for whole boxes points to Fees", async () => {
  const { staff, member, box, checkIn, eleven } = await fullBox();
  at(12);
  await checkIn(eleven);
  assert.ok((await recordNewLabel(staff, { boxId: box.id, tracking: tracking() })).ok);
  assert.deepEqual(await feesOf(member.id), []);
  at(61);
  const no = await chargeMissingDiscs(staff, box.id);
  assert.ok(!no.ok);
  assert.match(no.message, /Fees page/);
});

test("the disc comes back between the decision and the charge: nothing is charged", async () => {
  const { staff, member, last, checkIn, eleven } = await fullBox();
  at(10);
  await checkIn(eleven);
  for (const day of [16, 22, 60]) await runOnDay(day);
  const [fee] = await feesOf(member.id);
  assert.ok((await approveFee(staff, { feeId: fee!.id, amountCents: 2100 })).ok);
  await checkIn([last.code]);
  for (const day of [61, 62]) await runOnDay(day);
  assert.equal((await feesOf(member.id))[0]!.status, "waived");
  assert.deepEqual(await paymentsOf(member.id), []);
  assert.deepEqual((await mailsOf(member.id, "items_returned")).length, 1);
});

test("an email about the missing disc that never left the site opens no fee", async () => {
  const { member, checkIn, eleven } = await fullBox();
  at(10);
  await checkIn(eleven);
  await runOnDay(16);
  await runOnDay(22);
  await db().update(emailOutbox).set({ status: "failed" });
  assert.equal((await runOnDay(60)).toDecide, 0);
  assert.deepEqual(await feesOf(member.id), []);
});

test("only the free replacement came back, or only it is missing: the clock counts for the rest", async () => {
  for (const back of ["replacement", "order"] as const) {
    await emptyEverything();
    setClockForTests("2027-02-05T16:00:00Z");
    const [staff, member] = [await person("staff"), await person()];
    const heat = await disc("Heat", { copies: 2, cost: 1500 });
    const old = await deliveredBox(member.id, [[heat]], new Date("2027-01-20T18:00:00Z"));
    await db().insert(discIssues).values({ memberId: member.id, lineId: old.lines[0]!.lineId, copyId: old.lines[0]!.copyId });
    await checkInDisc(staff, { code: old.lines[0]!.code, condition: "damaged" });
    const box = await boxFor(member.id, [[await disc("Alien")]], { status: "ready", ordersNeeded: 1 });
    const spare = heat.copies.find((copy) => copy.id !== old.lines[0]!.copyId)!;
    for (const code of [box.lines[0]!.code, spare.code]) assert.ok((await packScan(staff, { boxId: box.id, code })).ok);
    assert.ok((await shipBox(staff, { boxId: box.id, tracking: tracking() })).ok);
    at(0);
    assert.ok((await markDelivered(staff, { boxId: box.id })).ok);
    at(10);
    assert.ok((await checkInDisc(staff, { code: back === "replacement" ? spare.code : box.lines[0]!.code, condition: "ok" })).ok);
    const missing = back === "replacement" ? "Alien" : "Heat";
    assert.deepEqual((await boxesWithMissingDiscs())[0]!.discs.map((one) => one.name), [missing]);
    assert.match((await words(member.id)).text, back === "replacement" ? /without Alien/ : /without the free replacement disc/);
    assert.equal((await runOnDay(16)).reminders, 1);
    assert.deepEqual((await mailsOf(member.id, "return_reminder"))[0]!.data, { boxNumber: box.number, dueDay: "2027-03-03", missing: [{ name: missing, format: "4K UHD" }] });
    await runOnDay(22);
    assert.equal((await runOnDay(60)).toDecide, 1);
  }
});

test("a box that came back before anybody marked it as delivered: the day can still be noted, and then it counts", async () => {
  const [staff, member] = [await person("staff"), await person()];
  const box = await boxFor(member.id, [await twelve(0), await twelve(6)], { status: "shipped", shippedAt: new Date("2027-02-08T18:00:00Z"), trackingNumber: tracking() });
  at(10);
  for (const line of box.lines.slice(1)) assert.ok((await checkInDisc(staff, { code: line.code, condition: "ok" })).ok);
  await runOnDay(40);
  assert.deepEqual(await kinds(member.id), []);
  assert.equal((await boxesWithMissingDiscs()).length, 1, "but Today shows it");
  assert.ok(!(await markDelivered(staff, { boxId: box.id, day: shopDayAfter(DELIVERED, 11) })).ok, "not after the return");
  assert.ok((await markDelivered(staff, { boxId: box.id, day: "2027-02-10" })).ok);
  assert.equal((await readBox(box.id)).status, "returning");
  assert.equal((await runOnDay(40)).overdue, 1);
});

test("a box from 2026 with a missing disc has no return date and never costs anything", async () => {
  const [staff, member] = [await person("staff"), await person()];
  const box = await deliveredBox(member.id, [[await disc("Alien"), await disc("Brazil")]], DELIVERED, new Date("2026-12-30T18:00:00Z"));
  at(5);
  await checkInDisc(staff, { code: box.lines[0]!.code, condition: "ok" });
  for (const day of [16, 22, 60, 61]) await runOnDay(day);
  assert.deepEqual([await kinds(member.id), await feesOf(member.id)], [[], []]);
  assert.equal((await boxesWithMissingDiscs()).length, 1);
  assert.equal((await db().select().from(rentalOrderLines).where(eq(rentalOrderLines.lineId, box.lines[1]!.lineId)))[0]!.condition, null);
  assert.equal((await audits("fee.proposed")).length, 0);
});
