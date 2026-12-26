// The unusual cases of a packing day: a copy that is missing, a "No", many deliveries at once, a refund note, an order without a plan.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, beforeEach, test } from "node:test";
import { eq } from "drizzle-orm";
import { db } from "../../src/db";
import { discCopies, payments, queueItems, subscriptions } from "../../src/db/schema";
import { askForSingleOrder } from "../../src/lib/account/box-requests";
import { setClockForTests } from "../../src/lib/clock";
import { renderEmail } from "../../src/lib/mail/render";
import { queuedIds } from "../../src/lib/queue/queue";
import { acceptSingleOrder, declineSingleOrder, markManyDelivered, packScan, unpackBox } from "../../src/lib/rentals/fulfilment";
import { copyMissing, shipWithoutDisc } from "../../src/lib/rentals/left-out";
import { ordersWithoutPlan, readBox as readDetail, readToday } from "../../src/lib/staff/boxes";
import { logSentence } from "../../src/lib/staff/log-words";
import { noteOnPayment, readPaymentNotes } from "../../src/lib/staff/payment-notes";
import { audits, boxFor, copyOf, copyStatus, disc, emptyEverything, feesOf, finish, lineOf, mailsOf, migrateTestDatabase, paymentsOf, person, readBox, secondDatabase, subscribe, tracking } from "./fixtures";
import { usePreviewGateway } from "../support/fake-cards";

before(migrateTestDatabase);
beforeEach(async () => {
  usePreviewGateway();
  await emptyEverything();
  setClockForTests("2027-02-01T16:00:00Z");
});
after(finish);

const mailText = async (memberId: string, kind: string) => {
  const mails = await mailsOf(memberId, kind);
  return mails.map((mail) => renderEmail(kind, mail.data as Record<string, unknown>).text);
};

async function toPack(copies = 1) {
  const [staff, member] = [await person("staff"), await person()];
  const [heat, alien, brazil] = [await disc("Heat", { copies }), await disc("Alien"), await disc("Brazil")];
  const box = await boxFor(member.id, [[alien, heat], [brazil]]);
  const line = box.lines.find((one) => one.name === "Heat")!;
  const missing = { boxId: box.id, lineId: line.lineId, code: line.code };
  return { staff, member, heat, alien, brazil, box, line, missing };
}

test("a missing copy is marked as lost and another one takes its place; a second click changes nothing", async () => {
  const { staff, box, line, missing, heat } = await toPack(2);
  const spare = heat.copies.find((copy) => copy.id !== line.copyId)!;
  const answer = await copyMissing(staff, missing);
  assert.ok(answer.ok);
  assert.match(answer.message, new RegExp(`${line.code} is marked as lost\\. Take ${spare.code} instead`));
  assert.deepEqual([await copyStatus(line.copyId), await copyStatus(spare.id), (await lineOf(line.lineId)).copyId], ["lost", "reserved", spare.id]);
  const again = await copyMissing(staff, missing);
  assert.ok(again.ok && again.repeat);
  assert.equal(await copyStatus(spare.id), "reserved");
  assert.equal((await audits("box.copy_missing")).length, 1);
  assert.ok((await packScan(staff, { boxId: box.id, code: spare.code })).ok);
  assert.ok(!(await copyMissing(staff, { ...missing, code: spare.code })).ok, "it is in the box");
});

test("no copy left: the box ships without the disc, which goes to the top of the queue, with one email and no charge", async () => {
  const { staff, member, heat, alien, box, line, missing } = await toPack();
  const wish = await disc("Wish");
  await db().insert(queueItems).values({ userId: member.id, discId: wish.id, position: 1 });
  const without = { boxId: box.id, lineId: line.lineId, reason: "Our last copy is missing" };
  assert.match(((await shipWithoutDisc(staff, without)) as { message: string }).message, /Mark it as missing first/);
  const answer = await copyMissing(staff, missing);
  assert.ok(answer.ok);
  assert.match(answer.message, /No other copy of Heat \(4K UHD\) is on the shelf/);
  assert.ok(!(await shipWithoutDisc(staff, { ...without, reason: " " })).ok);

  for (const code of box.lines.filter((one) => one !== line).map((one) => one.code)) assert.ok((await packScan(staff, { boxId: box.id, code })).ok);
  assert.equal((await readBox(box.id)).status, "ready");
  const done = await shipWithoutDisc(staff, without);
  assert.ok(done.ok);
  assert.match(done.message, /The box is complete/);
  assert.equal((await readBox(box.id)).status, "packed");
  assert.deepEqual((await readDetail(box.number))!.items.map((item) => item.name), ["Alien", "Brazil"]);
  assert.deepEqual(await queuedIds(member.id), [heat.id, wish.id]);
  const [text, ...more] = await mailText(member.id, "disc_left_out");
  assert.equal(more.length, 0);
  assert.match(text!, /Heat \(4K UHD\)[\s\S]*Our last copy is missing[\s\S]*top of your Movie Queue\. Nothing is charged/);
  assert.deepEqual([await feesOf(member.id), await paymentsOf(member.id)], [[], []]);
  assert.equal(logSentence("box.disc_left_out", (await audits("box.disc_left_out"))[0]!.data as Record<string, unknown>), 'Left out Heat (4K UHD): "Our last copy is missing", back at the top of the queue');
  assert.ok(!(await shipWithoutDisc(staff, without)).ok, "a second click finds nothing to leave out");
  assert.equal(await copyStatus(line.copyId), "lost");
  assert.equal(await copyStatus(alien.copies[0]!.id), "reserved");
});

test("a disc is not left out while a copy is on the shelf, when it is the only one of its order, or when the box is packed", async () => {
  const { staff, box, line, missing, heat, brazil } = await toPack();
  await copyMissing(staff, missing);
  const found = await copyOf(heat.id);
  assert.match(((await shipWithoutDisc(staff, { boxId: box.id, lineId: line.lineId, reason: "x" })) as { message: string }).message, new RegExp(`${found.code} is on the shelf`));
  const only = box.lines.find((one) => one.name === "Brazil")!;
  await copyMissing(staff, { boxId: box.id, lineId: only.lineId, code: only.code });
  assert.match(((await shipWithoutDisc(staff, { boxId: box.id, lineId: only.lineId, reason: "x" })) as { message: string }).message, /only disc of the order/);
  const extra = await copyOf(brazil.id);
  for (const code of [found.code, extra.code, box.lines[0]!.code]) assert.ok((await packScan(staff, { boxId: box.id, code })).ok);
  assert.equal((await readBox(box.id)).status, "packed");
  assert.match(((await copyMissing(staff, { boxId: box.id, lineId: line.lineId, code: found.code })) as { message: string }).message, /Unpack it first/);
  await unpackBox(staff, box.id);
  assert.ok((await copyMissing(staff, { boxId: box.id, lineId: line.lineId, code: found.code })).ok);
  for (const boxId of ["nope", randomUUID()]) assert.ok(!(await copyMissing(staff, { ...missing, boxId })).ok && !(await shipWithoutDisc(staff, { boxId, lineId: line.lineId, reason: "x" })).ok);
});

test("two packers miss a copy at the same moment and one spare is left: only one box gets it", async () => {
  const second = secondDatabase();
  try {
    const [staff, one, two] = [await person("staff"), await person(), await person()];
    const heat = await disc("Heat", { copies: 3 });
    const boxes = [await boxFor(one.id, [[heat], []]), await boxFor(two.id, [[heat], []])];
    const answers = await Promise.all(boxes.map((box, index) => copyMissing(staff, { boxId: box.id, lineId: box.lines[0]!.lineId, code: box.lines[0]!.code }, index ? second.database : undefined)));
    assert.ok(answers.every((answer) => answer.ok));
    const copies = await db().select().from(discCopies).where(eq(discCopies.discId, heat.id));
    assert.deepEqual(copies.map((copy) => copy.status).sort(), ["lost", "lost", "reserved"]);
    const held = await Promise.all(boxes.map(async (box) => (await lineOf(box.lines[0]!.lineId)).copyId));
    assert.equal(held.filter((id) => id === copies.find((copy) => copy.status === "reserved")!.id).length, 1);
    // The same button twice at the same moment marks one copy, not two.
    await copyOf(heat.id);
    await copyOf(heat.id);
    const holder = boxes[held.findIndex((id) => id === copies.find((copy) => copy.status === "reserved")!.id)]!;
    const code = copies.find((copy) => copy.status === "reserved")!.code;
    await Promise.all([undefined, second.database].map((database) => copyMissing(staff, { boxId: holder.id, lineId: holder.lines[0]!.lineId, code }, database)));
    assert.equal((await db().select().from(discCopies).where(eq(discCopies.status, "lost"))).length, 3);
  } finally {
    await second.close();
  }
});

test("no to one order alone: the member reads the reason once, the box waits, and they may ask again", async () => {
  const [staff, member] = [await person("staff"), await person()];
  const box = await boxFor(member.id, [[await disc("Alien")]]);
  const idle = await declineSingleOrder(staff, { boxId: box.id, reason: "x" });
  assert.ok(idle.ok && idle.repeat);
  assert.ok((await askForSingleOrder(member.id, box.id)).ok);
  assert.equal((await readToday()).singleRequests, 1);
  assert.ok(!(await declineSingleOrder(staff, { boxId: box.id, reason: "  " })).ok);
  const second = secondDatabase();
  try {
    await Promise.all([declineSingleOrder(staff, { boxId: box.id, reason: "A box costs us the same with one order" }), declineSingleOrder(staff, { boxId: box.id, reason: "A box costs us the same with one order" }, second.database)]);
  } finally {
    await second.close();
  }
  const [text, ...more] = await mailText(member.id, "single_declined");
  assert.equal(more.length, 0);
  assert.match(text!, /We can't do that this time[\s\S]*A box costs us the same with one order[\s\S]*ships when order 2 is in/);
  assert.deepEqual([(await readBox(box.id)).status, (await readBox(box.id)).singleRequestedAt, (await readToday()).singleRequests], ["open", null, 0]);
  setClockForTests("2027-02-03T16:00:00Z");
  assert.ok((await askForSingleOrder(member.id, box.id)).ok);
  assert.ok((await declineSingleOrder(staff, { boxId: box.id, reason: "Still no" })).ok);
  assert.equal((await mailsOf(member.id, "single_declined")).length, 2);
  assert.ok((await acceptSingleOrder(staff, { boxId: box.id, note: "They wrote again" })).ok);
  assert.ok(!(await declineSingleOrder(staff, { boxId: box.id, reason: "Too late" })).ok);
});

test("many boxes are delivered on one day, and a box that cannot be does not stop the others", async () => {
  const [staff, member] = [await person("staff"), await person()];
  const shipped = (day: string) => boxFor(member.id, [[], []], { status: "shipped", shippedAt: new Date(`${day}T18:00:00Z`), trackingNumber: tracking() });
  const boxes = [await shipped("2027-01-25"), await shipped("2027-01-26"), await shipped("2027-01-30")];
  const before = await boxFor(member.id, [[], []]);
  assert.deepEqual(await markManyDelivered(staff, { boxIds: [] }), { ok: false, message: "Tick the boxes that arrived.", done: 0 });
  const answer = await markManyDelivered(staff, { boxIds: [...boxes.map((box) => box.id), boxes[0]!.id, before.id, "nope"], day: "2027-01-28" });
  assert.deepEqual([answer.ok, answer.done], [false, 2]);
  assert.match(answer.message, new RegExp(`^2 boxes are delivered\\. Box ${boxes[2]!.number}: The delivery day cannot be before .+ Box ${before.number}: Box ${before.number} is ready`));
  assert.deepEqual((await Promise.all(boxes.map((box) => readBox(box.id)))).map((box) => box.status), ["delivered", "delivered", "shipped"]);
  assert.equal((await readBox(boxes[1]!.id)).deliveredAt!.toISOString(), "2027-01-28T18:00:00.000Z");
  assert.equal((await audits("box.delivered")).length, 2);
  const future = await markManyDelivered(staff, { boxIds: [boxes[2]!.id], day: "2027-02-02" });
  assert.deepEqual([future.ok, future.done], [false, 0]);
  assert.deepEqual(await markManyDelivered(staff, { boxIds: [boxes[2]!.id], day: "2027-02-01" }), { ok: true, message: "1 box is delivered.", done: 1 });
});

test("a refund note is kept on the payment and in the log, once, and moves no money", async () => {
  const [staff, member] = [await person("staff"), await person()];
  const [payment] = await db().insert(payments).values({ memberId: member.id, purpose: "subscription", amountCents: 4999, status: "succeeded", gateway: "preview", idempotencyKey: "k1", description: "Cinematic Gold, monthly plan" }).returning();
  const note = "Refunded in Stripe on February 1, asked by email";
  assert.ok((await noteOnPayment(staff, { paymentId: payment!.id, note: ` ${note} ` })).ok);
  assert.ok(((await noteOnPayment(staff, { paymentId: payment!.id, note })) as { repeat?: boolean }).repeat);
  for (const [paymentId, text] of [[payment!.id, " "], [payment!.id, "x".repeat(301)], ["nope", note], [randomUUID(), note]]) assert.ok(!(await noteOnPayment(staff, { paymentId: paymentId!, note: text! })).ok);
  assert.deepEqual((await readPaymentNotes([payment!.id])).get(payment!.id)!.map((entry) => [entry.note, entry.who]), [[note, staff.name]]);
  const [row] = await audits("payment.noted");
  assert.equal(logSentence("payment.noted", row!.data as Record<string, unknown>), `Note on Cinematic Gold, monthly plan, $49.99: "${note}"`);
  assert.deepEqual((await paymentsOf(member.id)).map((one) => [one.status, one.amountCents]), [["succeeded", 4999]]);
});

test("Today lists order 1 of members whose plan is paused or has ended, and nobody else", async () => {
  const waiting = async (status: "active" | "paused" | "cancelled" | null, over = {}) => {
    const member = await person();
    if (status) await subscribe(member.id, { status, ...over });
    return boxFor(member.id, [[await disc(`Film ${randomUUID()}`)]]);
  };
  const [paused, ended, never] = [await waiting("paused"), await waiting("cancelled"), await waiting(null)];
  const running = await waiting("active", { cancelAtPeriodEnd: true });
  const full = await person();
  await subscribe(full.id, { status: "paused" });
  await boxFor(full.id, [[await disc("Alien")], [await disc("Brazil")]]);
  assert.deepEqual((await ordersWithoutPlan()).map((row) => [row.number, row.plan]).sort(), [[paused.number, "paused"], [ended.number, "ended"], [never.number, "ended"]].sort());
  assert.deepEqual([(await readDetail(paused.number))!.noOrder2, (await readDetail(ended.number))!.noOrder2, (await readDetail(running.number))!.noOrder2], ["paused", "ended", null]);
  await db().update(subscriptions).set({ status: "active" }).where(eq(subscriptions.userId, paused.memberId));
  assert.equal((await ordersWithoutPlan()).length, 2);
});
