// Independent review: members, staff and the daily job at the same moment. No deadlock, no crash, and the stock adds up.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import { sql } from "drizzle-orm";
import { db } from "../../src/db";
import { boxes, discCopies, rentalOrderLines } from "../../src/db/schema";
import { askForSingleOrder, reportDamagedDisc } from "../../src/lib/account/box-requests";
import { changePlan, pausePlan, resumePlan } from "../../src/lib/account/subscription";
import { setClockForTests } from "../../src/lib/clock";
import { acceptSingleOrder, checkInDisc, finishWithoutReplacements, markDelivered, packScan, returnScanned, shipBox, unpackBox } from "../../src/lib/rentals/fulfilment";
import { runDaily } from "../../src/lib/rentals/jobs";
import { placeOrderInBox, PlacementError } from "../../src/lib/rentals/placement";
import { readRentalState } from "../../src/lib/rentals/state";
import { disc, emptyEverything, finish, migrateTestDatabase, person, subscribe, tracking } from "../staff/fixtures";
import { stripeGone, stripeStandIn } from "./stripe-stand-in";

const address = { fullName: "Ada", line1: "1 Main St", line2: "", city: "Milwaukee", region: "WI", postalCode: "53202", country: "US", phone: "" } as never;
// The same numbers every run, so a failure can be repeated.
let seed = 42;
const random = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const any = <T>(list: T[]): T | undefined => list[Math.floor(random() * list.length)];

before(async () => { await migrateTestDatabase(); await emptyEverything(); });
after(async () => { stripeGone(); await finish(); });

test("two hundred days of everybody at once", { timeout: 90_000 }, async () => {
  const stand = stripeStandIn();
  const at = (day: number) => new Date(Date.parse("2027-02-01T16:00:00Z") + day * 86_400_000);
  setClockForTests(at(0));
  const staff = await person("staff");
  const films = await Promise.all(Array.from({ length: 14 }, (_, i) => disc(`Film ${i}`, { copies: 3, cost: 1000 })));
  const filler = await Promise.all(Array.from({ length: 8 }, (_, i) => disc(`Filler ${i}`, { copies: 40, cost: 1000 })));
  const members = await Promise.all(Array.from({ length: 8 }, () => person()));
  for (const [i, one] of members.entries()) await subscribe(one.id, { currentPeriodStart: at(0), currentPeriodEnd: at(28), ordersCountedFrom: at(0), createdAt: at(0) }, i % 3 ? "cinematic-gold" : "infinite");
  const crashes: string[] = [];
  const done: Record<string, number> = {};
  const run = async (name: string, work: () => Promise<unknown>) => {
    try { const result = await work(); if ((result as { ok?: boolean } | undefined)?.ok !== false) done[name] = (done[name] ?? 0) + 1; }
    catch (error) { if (!(error instanceof PlacementError)) crashes.push(`${name}: ${String((error as { cause?: unknown }).cause ?? error).slice(0, 160)}`); }
  };
  for (let day = 0; day < 200; day += 4) {
    setClockForTests(at(day));
    stand.mode = any<typeof stand.mode>(["ok", "ok", "ok", "declined", "answer lost"])!;
    const live = await db().select().from(boxes).where(sql`status not in ('closed', 'cancelled')`);
    const codes = await db().select({ boxId: sql<string>`o.box_id`, lineId: rentalOrderLines.lineId, code: discCopies.code, member: sql<string>`o.member_id` }).from(rentalOrderLines).innerJoin(sql`rental_orders o`, sql`o.id = ${rentalOrderLines.orderId}`).innerJoin(discCopies, sql`${discCopies.id} = ${rentalOrderLines.copyId}`).where(sql`${rentalOrderLines.condition} is null`);
    const work: Promise<unknown>[] = [run("daily", () => runDaily()), run("daily", () => runDaily())];
    for (const one of members) for (let i = 0; i < 2; i += 1) {
      const wanted = [...new Set([any(films)!, any(films)!, any(films)!])].map((film) => film.id);
      work.push(run("order", async () => {
        const { next } = await readRentalState(one.id);
        const discIds = [...wanted, ...filler.map((film) => film.id)].slice(0, next.ok ? next.discsPerOrder : 6);
        return db().transaction((tx) => placeOrderInBox(tx, { memberId: one.id, idempotencyKey: randomUUID(), discIds, service: "ground", billing: address, delivery: address }));
      }));
    }
    const someone = any(members)!;
    work.push(run("change plan", () => changePlan(someone.id, any(["cinematic-gold", "masterpiece", "infinite"]))), run("pause", async () => { await pausePlan(someone.id); return resumePlan(someone.id, 12099); }));
    for (const box of live) {
      const mine = codes.filter((one) => one.boxId === box.id);
      if (box.status === "open") work.push(run("ask single", () => askForSingleOrder(box.memberId, box.id)), ...(random() < 0.3 ? [run("single", () => acceptSingleOrder(staff, { boxId: box.id, note: "asked" }))] : []));
      if (box.status === "ready") for (const one of mine) work.push(run("pack", () => packScan(staff, { boxId: box.id, code: one.code })));
      if (box.status === "ready" && random() < 0.5) work.push(run("finish without replacement", () => finishWithoutReplacements(staff, box.id)));
      if (box.status === "packed") work.push(random() < 0.1 ? run("unpack", () => unpackBox(staff, box.id)) : run("ship", () => shipBox(staff, { boxId: box.id, tracking: tracking(), overruleReason: "test" })));
      if (box.status === "shipped") work.push(run("deliver", () => markDelivered(staff, { boxId: box.id })));
      if (box.status === "delivered" && random() < 0.1) work.push(run("scan", () => returnScanned(staff, { boxId: box.id })));
      if (box.status === "returning") for (const one of mine) work.push(run("check in", () => checkInDisc(staff, { code: one.code, condition: random() < 0.1 ? "damaged" : "ok" })));
      const broken = any(mine);
      if (broken && random() < 0.1) work.push(run("report", () => reportDamagedDisc(broken.member, broken.lineId, "")));
    }
    await Promise.all(work);
    const twice = await db().execute(sql`select l.copy_id from rental_order_lines l join rental_orders o on o.id = l.order_id join boxes b on b.id = o.box_id where l.condition is null and b.status not in ('closed', 'cancelled') group by 1 having count(*) > 1`);
    assert.equal(twice.length, 0, `day ${day}: a copy is promised twice`);
    const wrong = await db().execute(sql`select b.status as box, c.status as copy from rental_order_lines l join rental_orders o on o.id = l.order_id join boxes b on b.id = o.box_id join disc_copies c on c.id = l.copy_id
      where l.condition is null and ((b.status in ('open', 'ready', 'packed') and c.status <> 'reserved') or (b.status in ('shipped', 'delivered', 'returning') and c.status <> 'out'))`);
    assert.deepEqual([...wrong], [], `day ${day}`);
  }
  assert.deepEqual(crashes, []);
  const early = await db().execute(sql`select 1 from fees where status = 'charged' and charged_at < notified_at + interval '24 hours'`);
  assert.equal(early.length, 0, "a fee was charged less than 24 hours after its notice");
  for (const step of ["order", "pack", "ship", "deliver", "check in", "daily", "change plan"]) assert.ok(done[step], `${step} never happened: ${JSON.stringify(done)}`);
  console.log(`# happened: ${JSON.stringify(done)}`);
});
