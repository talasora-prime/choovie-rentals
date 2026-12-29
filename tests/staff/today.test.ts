// Today and the counts in the staff menu: the order of the work, and numbers that agree with the lists behind them.
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { eq } from "drizzle-orm";
import { GET } from "../../src/app/api/staff/work/route";
import { isOpen, sideOf } from "../../src/components/staff/nav";
import { db } from "../../src/db";
import { boxes, discCopies, fees, jobRuns, rentalOrders, titles, users } from "../../src/db/schema";
import { setClockForTests } from "../../src/lib/clock";
import { checkInDisc, packScan } from "../../src/lib/rentals/fulfilment";
import { dailyIsLate } from "../../src/lib/rentals/jobs";
import { setStaffSessionForTests } from "../../src/lib/staff/access";
import { countBoxes, firstBox, listBoxes, readToday, type Today } from "../../src/lib/staff/boxes";
import { readFacts } from "../../src/lib/staff/facts";
import { latestLog, readLog } from "../../src/lib/staff/log";
import { countLow, searchTitles } from "../../src/lib/staff/stock";
import { tasksFor, type Waiting } from "../../src/lib/staff/tasks";
import { readOpenWork } from "../../src/lib/staff/work";
import { boxFor, deliveredBox, disc, emptyEverything, finish, migrateTestDatabase, person, subscribe } from "./fixtures";

const NOW = new Date("2027-03-20T16:00:00Z");
before(migrateTestDatabase);
beforeEach(async () => {
  await emptyEverything();
  setClockForTests(NOW);
});
after(async () => {
  setStaffSessionForTests(undefined);
  await finish();
});

const NOTHING: Today = {
  singleRequests: 0, ready: 0, priority: 0, packed: 0, arriving: 0, newLabels: 0, lostReturns: 0, overdue: 0, missing: 0, returning: 0, waiting: 0, out: 0,
  pendingFees: 0, failedFees: 0, failedEmails: 0, openIssues: 0, job: { last: NOW, due: null, late: false },
};
const waiting = (today: Partial<Today>, more: Partial<Waiting> = {}): Waiting => ({ today: { ...NOTHING, ...today }, first: { ready: null, packed: null }, newLabels: [], lost: [], stuck: [], renewals: [], server: { problems: [], silent: false, at: null }, ...more });
const box = (number: number) => ({ id: String(number), number, member: `Member ${number}`, deliveredAt: null });

test("nothing to do gives an empty list, also when boxes are only on their way", () => {
  assert.deepEqual(tasksFor(waiting({ waiting: 4, out: 12, overdue: 2, openIssues: 1 })), []);
});

test("a problem on the server comes first, and so does a check that has stopped", () => {
  const server = (problems: string[], silent = false) => tasksFor(waiting({ ready: 1 }, { server: { problems, silent, at: NOW } })).map(({ key, tone }) => [key, tone]);
  assert.deepEqual(server(["the disk is 91% full"]), [["server", "bad"], ["ready", "plain"]]);
  assert.deepEqual(server([], true), [["server-silent", "warn"], ["ready", "plain"]]);
  assert.deepEqual(server([]), [["ready", "plain"]]);
});

test("the work is sorted by urgency, and each line leads to its own page", () => {
  const all = tasksFor(waiting(
    { ready: 9, priority: 1, packed: 1, singleRequests: 2, failedEmails: 1, failedFees: 1, returning: 3, arriving: 2, pendingFees: 1, missing: 4, job: { last: null, due: NOW, late: true } },
    {
      first: { ready: 1044, packed: 1050 }, newLabels: [box(7)], lost: [box(8)], stuck: [{ ...box(9), memberId: "m", openedAt: NOW, plan: "paused" }],
      renewals: [{ memberId: "m1", member: "Ben", tries: 3, givenUp: true }, { memberId: "m2", member: "Ada", tries: 1, givenUp: false }],
    },
  ));
  assert.deepEqual(all.map(({ key, title, go }) => [key, title, go?.href ?? null]), [
    ["job", "The daily job is late", "/staff/jobs"],
    ["ready", "Pack 9 boxes", "/staff/boxes/1044"],
    ["packed", "Ship 1 box", "/staff/boxes/1050"],
    ["single", "Answer 2 members who want order 1 shipped alone", "/staff/orders?view=waiting"],
    ["emails", "1 email could not be sent", "/staff/emails?show=failed"],
    ["failed-fees", "1 fee could not be charged", "/staff/fees?view=failed"],
    ["renewals", "2 plans could not be renewed", null],
    ["labels", "Send 1 new return label", "/staff/boxes/7"],
    ["returning", "Check in 2 boxes", "/staff/check-in"], // The lost one has a line of its own.
    ["arriving", "Tick 2 boxes that may have arrived", "/staff/orders?view=out"],
    ["fees", "Decide 1 fee", "/staff/fees"],
    ["missing", "Find the discs missing from 4 returns", "/staff/check-in#missing"],
    ["lost", "Look for 1 return that never arrived", "/staff/boxes/8"],
    ["stuck", "1 first order cannot get an order 2", "/staff/boxes/9"],
  ]);
  assert.match(all[0]!.why, /^Its first run was due on Mar 20, 2027, 11:00\sAM\./);
  assert.equal(all.find(({ key }) => key === "failed-fees")!.why, "Try again, or waive it.");
  assert.deepEqual(all.find(({ key }) => key === "renewals")!.about!.map(({ label }) => label), ["Ben, 3 tries, no more", "Ada, 1 try"]);
});

test("several boxes have their names in the line, and the button opens the list they are in", () => {
  const [labels, lost, stuck] = tasksFor(waiting({ returning: 2 }, { newLabels: [box(1), box(2)], lost: [box(3), box(4)], stuck: [5, 6].map((n) => ({ ...box(n), memberId: "m", openedAt: NOW, plan: "ended" as const })) }));
  assert.deepEqual([labels, lost, stuck].map((task) => [task!.go, task!.about!.length]), [
    [{ label: "Open list", href: "/staff/orders?view=overdue" }, 2], [{ label: "Open list", href: "/staff/orders?view=returning" }, 2], [{ label: "Open list", href: "/staff/orders?view=waiting" }, 2],
  ]);
});

test("Start packing opens the box that the list starts with: Priority Mail first, a paused member last", async () => {
  const film = await disc("Alien", { copies: 9 });
  const [late, slow, fast] = [await person(), await person(), await person()];
  await deliveredBox(late.id, [[film]], new Date("2027-02-10T18:00:00Z"));
  const paused = await boxFor(late.id, [[film], [film]], { service: "priority", readyAt: new Date("2027-03-01T10:00:00Z") });
  assert.equal(await firstBox("ready"), paused.number, "better than nothing");
  const ground = await boxFor(slow.id, [[film], [film]], { readyAt: new Date("2027-03-02T10:00:00Z") });
  assert.equal(await firstBox("ready"), ground.number);
  const priority = await boxFor(fast.id, [[film], [film]], { service: "priority", readyAt: new Date("2027-03-03T10:00:00Z") });
  assert.equal(await firstBox("ready"), priority.number);
  const { rows } = await listBoxes("ready", "", 1);
  assert.equal(await firstBox("ready"), rows.find((row) => !row.paused)!.number);
  assert.equal(await firstBox("packed"), null);
  assert.equal((await readToday()).priority, 2);
});

test("the counts in the menu are the counts of the lists, and only staff get them", async () => {
  const film = await disc("Alien", { copies: 20 });
  const [staff, a, b, c, d] = [await person("staff"), await person(), await person(), await person(), await person()];
  await boxFor(a.id, [[film]]);
  await boxFor(b.id, [[film], [film]]);
  await boxFor(c.id, [[film], [film]], { status: "packed" });
  await boxFor(d.id, [[film]], { status: "closed" });
  const back = await deliveredBox(d.id, [[film], [film]], new Date("2027-03-10T18:00:00Z"));
  await deliveredBox(a.id, [[film]], new Date("2027-03-10T18:00:00Z"));
  await db().update(boxes).set({ status: "returning", returnScannedAt: new Date("2027-03-18T18:00:00Z") }).where(eq(boxes.id, back.id));
  const fee = { memberId: a.id, reason: "x", amountCents: 700 };
  await db().insert(fees).values([{ ...fee, kind: "label", subject: "1", status: "pending" }, { ...fee, kind: "label", subject: "2", status: "failed" }, { ...fee, kind: "label", subject: "3", status: "waived" }]);

  const agree = async (expected: { orders: number; checkIn: number; fees: number }) => {
    const [work, lists, today] = [await readOpenWork(), await countBoxes(), await readToday()];
    assert.deepEqual(work, expected);
    assert.deepEqual(work, { orders: lists.ready + lists.packed, checkIn: lists.returning, fees: today.pendingFees + today.failedFees });
    assert.deepEqual([today.ready, today.packed, today.waiting, today.out, today.returning, today.missing], [lists.ready, lists.packed, lists.waiting, lists.out, lists.returning, lists.missing]);
  };
  await agree({ orders: 2, checkIn: 1, fees: 2 });
  // One disc is here: the rest is missing, not on its way.
  assert.ok((await checkInDisc(staff, { code: back.lines[0]!.code, condition: "ok" })).ok);
  await agree({ orders: 2, checkIn: 0, fees: 2 });

  for (const who of [null, a.id, "00000000-0000-4000-8000-000000000000"]) {
    setStaffSessionForTests(who);
    const answer = await GET();
    assert.deepEqual([answer.status, await answer.json()], [404, { error: "Not found" }]);
  }
  setStaffSessionForTests(staff.id);
  const answer = await GET();
  assert.equal(answer.headers.get("cache-control"), "no-store");
  assert.deepEqual([answer.status, await answer.json()], [200, { orders: 2, checkIn: 0, fees: 2 }]);
});

test("the small facts: orders by Milwaukee day, members by plan, discs by place", async () => {
  const empty = await readFacts();
  assert.equal(empty.orders.length, 30);
  assert.ok(empty.orders.every(({ n }) => n === 0));
  assert.deepEqual([empty.members.total, empty.discs.shelf, empty.discs.low], [0, 0, 0]);

  const film = await disc("Alien", { copies: 6 });
  const people = await Promise.all(Array.from({ length: 5 }, () => person()));
  const days = ["2027-03-20T05:01:00Z", "2027-03-20T04:59:00Z", "2027-02-19T06:30:00Z", "2027-02-19T05:30:00Z"]; // Today, yesterday, the first day, the day before it.
  for (const [index, day] of days.entries()) {
    const made = await boxFor(people[index]!.id, [[film]]);
    await db().update(rentalOrders).set({ createdAt: new Date(day) }).where(eq(rentalOrders.boxId, made.id));
  }
  const cancelled = await boxFor(people[4]!.id, [[film]]);
  await db().update(rentalOrders).set({ createdAt: new Date("2027-03-20T10:00:00Z"), status: "cancelled" }).where(eq(rentalOrders.boxId, cancelled.id));

  const end = (day: string) => ({ currentPeriodEnd: new Date(`${day}T12:00:00Z`) });
  await subscribe(people[0]!.id, end("2027-03-25"));
  await subscribe(people[1]!.id, { ...end("2027-03-25"), cancelAtPeriodEnd: true }, "infinite");
  await subscribe(people[2]!.id, { ...end("2027-03-25"), status: "paused" });
  await subscribe(people[3]!.id, { ...end("2027-04-15"), gateway: "stripe" });
  await subscribe(people[4]!.id, { ...end("2027-03-25"), status: "cancelled" });
  const sold = await disc("Heat", { copies: 3 });
  await db().update(discCopies).set({ status: "sold" }).where(eq(discCopies.id, sold.copies[0]!.id));
  await db().update(discCopies).set({ status: "damaged", previewData: false }).where(eq(discCopies.id, sold.copies[1]!.id));

  const facts = await readFacts();
  assert.deepEqual(facts.orders.filter(({ n }) => n > 0), [{ day: "2027-02-19", n: 1 }, { day: "2027-03-19", n: 1 }, { day: "2027-03-20", n: 1 }]);
  assert.deepEqual([facts.orders[0]!.day, facts.orders.at(-1)!.day], ["2027-02-19", "2027-03-20"]);
  assert.deepEqual(facts.members.plans.map(({ slug, members }) => [slug, members]), [["cinematic-gold", 3], ["infinite", 1]]);
  const { plans: _plans, ...counted } = facts.members;
  assert.deepEqual(counted, { total: 4, paused: 1, ending: 1, renewing: 1, preview: 3 });
  assert.deepEqual(facts.discs, { shelf: 2, reserved: 5, out: 0, broken: 1, preview: 7, low: 2 });
});

test("the number of low titles is the length of the list it leads to", async () => {
  await disc("Alien", { copies: 1 });
  await disc("Heat", { copies: 2 });
  const hidden = await disc("Ran", { copies: 0 });
  await disc("Tron", { copies: 0 });
  await db().update(titles).set({ hidden: true }).where(eq(titles.slug, hidden.slug));
  assert.equal(await countLow(), 2);
  assert.equal((await searchTitles("", "low", 1)).total, 2);
});

test("the latest activity names each box once, not each disc", async () => {
  const film = await disc("Alien", { copies: 3 });
  const [staff, member] = [await person("staff"), await person()];
  const made = await boxFor(member.id, [[film], [film]]);
  for (const { code } of made.lines) assert.ok((await packScan(staff, { boxId: made.id, code })).ok);
  assert.deepEqual((await latestLog(8)).map(({ action, link }) => [action, link?.label]), [["box.packed", `Box ${made.number}`]]);
  assert.ok((await readLog({ who: "", box: "", copy: "", area: "all" }, 1)).total > 1, "the Activity page keeps them all");
  // The number stays in the record when the box is gone.
  await db().delete(users).where(eq(users.id, member.id));
  assert.deepEqual((await latestLog(8)).map(({ link, box: number }) => [link, number]), [[null, String(made.number)]]);
});

test("a new shop is only late when its first daily run was due and did not come", async () => {
  const state = (at: string) => dailyIsLate(new Date(at));
  assert.deepEqual(await state("2027-03-20T16:00:00Z"), { last: null, due: null, late: false }, "a shop without anybody waits for nothing");
  const first = await person("admin");
  const opened = (at: string) => db().update(users).set({ createdAt: new Date(at) }).where(eq(users.id, first.id));
  const due = new Date("2027-03-20T15:00:00Z"); // 10:00 a.m. in summer time.
  for (const at of ["2027-03-20T14:59:00Z", "2027-03-19T15:01:00Z", "2027-03-20T04:30:00Z"]) {
    await opened(at);
    assert.deepEqual(await state("2027-03-20T17:00:00Z"), { last: null, due, late: false }, at);
    assert.equal((await state("2027-03-20T17:00:01Z")).late, true, at);
  }
  await opened("2027-03-13T17:00:00Z"); // The night in between, the clocks change.
  assert.deepEqual((await state("2027-03-13T18:00:00Z")).due, new Date("2027-03-14T15:00:00Z"));
  await db().insert(jobRuns).values({ job: "daily", forDay: "2027-03-14", startedAt: due });
  assert.equal((await state("2027-03-14T18:00:00Z")).late, true, "a run that never finished does not count");
});

test("a run of the daily job takes its line away", async () => {
  await person("admin"); // Made long before the day of this test.
  const jobs = async () => tasksFor(waiting({ job: (await readToday()).job })).length;
  assert.equal(await jobs(), 1);
  await db().insert(jobRuns).values({ job: "daily", forDay: "2027-03-20", startedAt: NOW, finishedAt: NOW });
  assert.equal(await jobs(), 0);
});

test("the menu marks the page that is open, also on the pages below it", () => {
  const today = { href: "/staff", label: "Today" } as Parameters<typeof isOpen>[0];
  const orders = { href: "/staff/orders", label: "Orders", also: "/staff/boxes" } as Parameters<typeof isOpen>[0];
  assert.deepEqual(["/staff", "/staff/", "/staff/orders"].map((path) => isOpen(today, path)), [true, true, false]);
  assert.deepEqual(["/staff/orders", "/staff/orders/slips", "/staff/boxes/1042/slip", "/staff/ordersx", "/staff"].map((path) => isOpen(orders, path)), [true, true, true, false, false]);
  assert.deepEqual(["open", "folded", "auto", "x", "", undefined].map((value) => sideOf(value)), ["open", "folded", "auto", "auto", "auto", "auto"]);
});
