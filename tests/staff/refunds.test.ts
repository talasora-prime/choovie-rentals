// Money back to the card, from the staff area. The rule that matters: the same money never goes back twice.
import assert from "node:assert/strict";
import { after, afterEach, before, beforeEach, test } from "node:test";
import { eq } from "drizzle-orm";
import { db } from "../../src/db";
import { payments } from "../../src/db/schema";
import { setClockForTests } from "../../src/lib/clock";
import { chargeMember } from "../../src/lib/payments";
import { readPaymentNotes } from "../../src/lib/staff/payment-notes";
import { refundPayment } from "../../src/lib/staff/refunds";
import { useFakeCards, usePreviewGateway, type FakeCards } from "../support/fake-cards";
import { audits, emptyEverything, finish, mailsOf, migrateTestDatabase, person, secondDatabase } from "./fixtures";

let cards: FakeCards;
const loud = console.error;
before(migrateTestDatabase);
beforeEach(async () => {
  await emptyEverything();
  setClockForTests("2027-02-01T16:00:00Z");
  cards = useFakeCards();
  console.error = () => {};
});
afterEach(() => {
  console.error = loud;
  usePreviewGateway();
});
after(finish);

const debt = (memberId: string) => ({ memberId, purpose: "subscription" as const, amountCents: 4999, description: "Cinematic Gold, monthly plan", idempotencyKey: `plan:${memberId}` });
async function paid() {
  const [staff, member] = [await person("staff"), await person()];
  const charge = await chargeMember(debt(member.id));
  assert.ok(charge.ok);
  const read = async () => (await db().select().from(payments).where(eq(payments.id, charge.paymentId)))[0]!;
  const refund = async (amountCents: number, over: { seen?: number; reason?: string; database?: Parameters<typeof refundPayment>[2] } = {}) =>
    refundPayment(staff, { paymentId: charge.paymentId, amountCents, seen: over.seen ?? (await read()).refundedCents, reason: over.reason ?? "Asked by email" }, over.database);
  const back = () => cards.back.get(charge.reference!) ?? 0;
  return { staff, member, id: charge.paymentId, reference: charge.reference!, read, refund, back };
}

test("a part, then the rest: the state, the log and the emails say so", async () => {
  const { member, id, read, refund, back } = await paid();
  assert.ok((await refund(1000)).ok);
  assert.deepEqual([back(), (await read()).refundedCents, (await read()).status], [1000, 1000, "succeeded"]);
  const rest = await refund(3999, { reason: "Box never came" });
  assert.match(rest.message, /\$39\.99 is on its way back/);
  assert.deepEqual([back(), (await read()).refundedCents, (await read()).status], [4999, 4999, "refunded"]);
  assert.deepEqual((await mailsOf(member.id)).filter((mail) => mail.kind === "payment_refunded").length, 2);
  assert.deepEqual((await readPaymentNotes([id])).get(id)!.map((entry) => entry.note), ['Sent back $10.00: "Asked by email"', 'Sent back $39.99: "Box never came"']);
  assert.match((await refund(1)).message, /already went back completely/);
});

test("two clicks at the same moment send the money back once", async () => {
  const { refund, back } = await paid();
  const other = secondDatabase();
  try {
    const both = await Promise.all([refund(2000, { seen: 0 }), refund(2000, { seen: 0, database: other.database })]);
    assert.equal(both.filter((result) => result.ok).length, 1);
    assert.match(both.find((result) => !result.ok)!.message, /Someone else just refunded/);
    assert.deepEqual([back(), cards.refunds], [2000, 1]);
  } finally {
    await other.close();
  }
});

test("an answer that got lost, and a refund made in the Stripe Dashboard, are taken over and not repeated", async () => {
  const { read, refund, back } = await paid();
  cards.refundAnswer = "lost";
  assert.match((await refund(4999)).message, /no clear answer/);
  assert.equal((await read()).refundedCents, 0);
  cards.refundAnswer = "ok";
  assert.match((await refund(4999)).message, /already went back, so nothing was sent now/);
  assert.deepEqual([back(), cards.refunds, (await read()).status], [4999, 1, "refunded"]);
  assert.equal((await audits("payment.refund_seen")).length, 1);
});

test("no answer from Stripe changes nothing", async () => {
  const { read, refund, back } = await paid();
  cards.mood = "silence";
  assert.match((await refund(4999)).message, /no clear answer/);
  assert.deepEqual([back(), (await read()).status, (await read()).refundedCents, (await audits("payment.refunded")).length], [0, "succeeded", 0, 0]);
});

test("wrong amounts, no reason and unpaid payments are refused", async () => {
  const { staff, refund } = await paid();
  for (const amount of [0, -5, 5000, 10.5, Number.NaN]) assert.match((await refund(amount)).message, /up to \$49\.99/);
  assert.match((await refund(100, { reason: " " })).message, /Write why/);
  assert.match((await refundPayment(staff, { paymentId: "x", amountCents: 1, seen: 0, reason: "x" })).message, /does not exist/);
  const other = await person();
  cards.mood = "declined";
  const no = await chargeMember(debt(other.id));
  assert.match((await refundPayment(staff, { paymentId: (no as { paymentId: string }).paymentId, amountCents: 1, seen: 0, reason: "x" })).message, /Only a paid payment/);
  assert.equal(cards.refunds, 0);
});

test("after a full refund the same thing can be paid again, with new money", async () => {
  const { member, refund } = await paid();
  assert.ok((await refund(4999)).ok);
  const again = await chargeMember(debt(member.id));
  assert.ok(again.ok && !again.replayed);
  assert.equal(cards.intents.size, 2);
});

test("a preview payment is only marked", async () => {
  usePreviewGateway();
  const { read, refund } = await paid();
  assert.match((await refund(4999)).message, /No money moves/);
  assert.equal((await read()).status, "refunded");
});
