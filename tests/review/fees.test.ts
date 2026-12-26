// Independent review: the return rules and fees against a clock, a flaky payment service and people who act at the wrong moment.
import { db } from "../../src/db";
import { emailOutbox } from "../../src/db/schema";
import assert from "node:assert/strict";
import { after, afterEach, before, beforeEach, test } from "node:test";
import { setClockForTests, shopDayAfter } from "../../src/lib/clock";
import { chargeFee, retryFee, waiveFee } from "../../src/lib/rentals/fees";
import { checkInDisc, returnScanned } from "../../src/lib/rentals/fulfilment";
import { runDaily } from "../../src/lib/rentals/jobs";
import { applyReturnRules } from "../../src/lib/rentals/returns";
import { deliveredBox, disc, emptyEverything, feesOf, finish, lineOf, mailsOf, migrateTestDatabase, paymentsOf, person, readBox, secondDatabase, type TestDisc } from "../staff/fixtures";
import { stripeGone, stripeStandIn } from "./stripe-stand-in";

const DELIVERED = new Date("2027-02-11T05:00:00Z"); // 11 p.m. on February 10 in Milwaukee

before(async () => { stripeGone(); await migrateTestDatabase(); });
beforeEach(async () => { await emptyEverything(); setClockForTests("2027-02-11T16:00:00Z"); });
afterEach(stripeGone);
after(finish);

const clockTo = (day: number, time = "16:00:00") => setClockForTests(`${shopDayAfter(DELIVERED, day)}T${time}Z`);
async function runOn(day: number, time?: string) {
  clockTo(day, time);
  const run = await runDaily();
  assert.ok(run.ran);
  return run.result;
}
async function out(discs?: TestDisc[][]) {
  const [staff, member] = [await person("staff"), await person()];
  const box = await deliveredBox(member.id, discs ?? [[await disc("Alien", { cost: 2999 }), await disc("Brazil", { cost: 1999 })]], DELIVERED);
  return { staff, member, box };
}
test("no charge is ever closer than 24 hours to its notice, at any hour the job runs", async () => {
  const { member } = await out();
  await runOn(16);
  await runOn(28, "16:00:00");
  for (const time of ["16:00:01", "20:00:00"]) assert.equal((await runOn(28, time)).charged, 0);
  assert.equal((await runOn(29, "15:59:59")).charged, 0);
  assert.equal((await runOn(29, "16:00:00")).charged, 1);
  const [fee] = await feesOf(member.id);
  assert.ok(fee!.chargedAt!.getTime() - fee!.notifiedAt!.getTime() >= 24 * 3_600_000);
});

test("rules for one box from two processes at the same moment: one notice", async () => {
  const second = secondDatabase();
  try {
    const { member, box } = await out();
    for (const day of [16, 22, 28, 60]) {
      clockTo(day);
      await Promise.all([applyReturnRules(box.id), applyReturnRules(box.id, second.database), applyReturnRules(box.id)]);
      await db().update(emailOutbox).set({ status: "sent" }); // a fee needs an email that left on an earlier day
    }
    assert.deepEqual((await mailsOf(member.id)).map((one) => one.kind), ["return_reminder", "return_overdue", "label_fee_notice", "purchase_notice"]);
    assert.equal((await feesOf(member.id)).length, 3);
  } finally { await second.close(); }
});

test("a scan and the charge at the same moment: either waived and unpaid, or charged and paid", async () => {
  for (let round = 0; round < 10; round += 1) {
    await emptyEverything();
    const { staff, member, box } = await out();
    await runOn(16);
    await runOn(28);
    clockTo(29, "17:00:00");
    const [fee] = await feesOf(member.id);
    await Promise.all([chargeFee({ id: null }, fee!.id), returnScanned(staff, { boxId: box.id })]);
    const [after] = await feesOf(member.id);
    const paid = await paymentsOf(member.id);
    assert.ok(["charged", "waived"].includes(after!.status), after!.status);
    assert.equal(paid.length, after!.status === "charged" ? 1 : 0);
  }
});

test("one disc comes back and one does not: the job never charges the missing one alone", async () => {
  const { staff, member, box } = await out();
  await runOn(16);
  await runOn(28);
  assert.ok((await checkInDisc(staff, { code: box.lines[0]!.code, condition: "ok" })).ok);
  for (const day of [29, 60, 61, 90]) assert.equal((await runOn(day)).charged, 0);
  // The label fee ended with the return. The missing disc waits for a person: no notice, no money.
  assert.deepEqual((await feesOf(member.id)).map((one) => [one.kind, one.status]), [["label", "waived"], ["replacement", "pending"]]);
  assert.equal((await mailsOf(member.id, "purchase_notice")).length, 0);
  assert.deepEqual(await paymentsOf(member.id), []);
  assert.equal((await readBox(box.id)).status, "returning");
});

// ---- findings: fixed ones stay as a guard, the open one is marked todo

test("a payment that never reached Stripe is not sent the next day when the discs are back", async () => {
  const stripe = stripeStandIn();
  const { staff, member, box } = await out();
  await runOn(16);
  await runOn(60);
  stripe.mode = "unreachable";
  assert.equal((await runOn(61)).unanswered, 2);
  assert.equal(stripe.keptCents(), 0, "nobody paid yet");
  for (const line of box.lines) assert.ok((await checkInDisc(staff, { code: line.code, condition: "ok" })).ok);
  assert.equal((await readBox(box.id)).status, "closed");
  stripe.mode = "ok";
  await runOn(62);
  assert.equal((await lineOf(box.lines[0]!.lineId)).condition, "ok");
  assert.equal(stripe.keptCents(), 0, `the member paid ${stripe.keptCents()} cents for discs that are on our shelf`);
  assert.equal((await feesOf(member.id)).some((one) => one.status === "charged"), false);
});

test("a payment that never reached Stripe is not sent the next day when USPS scanned the return", async () => {
  const stripe = stripeStandIn();
  const { staff, box } = await out();
  await runOn(16);
  await runOn(28);
  stripe.mode = "unreachable";
  await runOn(29);
  assert.ok((await returnScanned(staff, { boxId: box.id })).ok);
  stripe.mode = "ok";
  await runOn(30);
  assert.equal(stripe.keptCents(), 0, "scanned before the charge, so the label fee is waived");
});

test("a label fee is paid but the answer is lost: the next run finds the payment and does not charge again", async () => {
  const stand = stripeStandIn();
  const { member } = await out();
  await runOn(16);
  await runOn(28);
  stand.mode = "answer lost";
  await runOn(29);
  stand.mode = "ok";
  for (const day of [30, 31]) await runOn(day);
  assert.equal(stand.keptCents(), 700);
  assert.equal((await feesOf(member.id))[0]!.status, "charged");
});

test("FINDING: the job was down from day 15 to day 27: the first thing the member hears is a fee", async () => {
  const { member } = await out();
  await runOn(28);
  const kinds = (await mailsOf(member.id)).map((one) => one.kind);
  assert.ok(kinds.includes("return_overdue") || kinds.includes("return_reminder"), `only ${kinds.join()}`);
});

test("the money was taken, the answer got lost, and then the disc comes back or staff waive the fee: the money goes back", async () => {
  for (const act of ["check-in", "scan", "waive"] as const) {
    await emptyEverything();
    const stand = stripeStandIn();
    const { staff, member, box } = await out([[await disc("Alien", { cost: 2999 })]]);
    await runOn(16);
    await runOn(60);
    stand.mode = "answer lost";
    await runOn(61);
    assert.equal(stand.keptCents(), 2999, "taken, but we don't know");
    stand.mode = "ok";
    clockTo(61, "18:00:00");
    const [fee] = await feesOf(member.id);
    const done = act === "check-in" ? await checkInDisc(staff, { code: box.lines[0]!.code, condition: "ok" }) : act === "scan" ? await returnScanned(staff, { boxId: box.id }) : await waiveFee(staff, { feeId: fee!.id, reason: "kind" });
    assert.ok(done.ok, act);
    for (const day of [62, 63]) await runOn(day);
    assert.equal(stand.keptCents(), 0, act);
    assert.equal((await feesOf(member.id))[0]!.status, "waived", act);
  }
});

test("staff press Retry five times while the job runs and the disc is checked in: paid at most once, and never for a disc on our shelf", async () => {
  for (let round = 0; round < 8; round += 1) {
    await emptyEverything();
    const stand = stripeStandIn();
    const { staff, member, box } = await out([[await disc("Alien", { cost: 2999 })]]);
    await runOn(16);
    await runOn(60);
    stand.mode = "declined";
    await runOn(61);
    assert.equal((await feesOf(member.id))[0]!.status, "failed");
    stand.mode = "ok";
    clockTo(62);
    const [fee] = await feesOf(member.id);
    const back = round % 2 ? [checkInDisc(staff, { code: box.lines[0]!.code, condition: "ok" })] : [];
    await Promise.all([...Array.from({ length: 5 }, () => retryFee(staff, fee!.id)), runDaily(), ...back]);
    await runOn(63);
    const [after] = await feesOf(member.id);
    assert.equal(stand.keptCents(), after!.status === "charged" ? 2999 : 0, `${after!.status}, ${stand.keptCents()} cents`);
    if (!round || round % 2 === 0) assert.equal(after!.status, "charged");
  }
});
