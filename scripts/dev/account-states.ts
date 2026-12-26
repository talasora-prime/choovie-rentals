// Members in every state the account pages must show, for a lane's own dev database:
//   npx tsx --env-file=.env scripts/dev/account-states.ts [2027-03-10] [prefix] [state...]
// A prefix makes a second set beside the first one, such as e2e-waiting@example.com. States after it: only these.
// Log in as <state>@example.com with the password below. Late returns need a server with the same moved clock, because the
// return rules start on January 1, 2027: NODE_OPTIONS="--require ./scripts/dev/moved-clock.cjs" MOVED_CLOCK=2027-03-10 npm run dev
import { randomUUID } from "node:crypto";
import { and, eq, inArray, isNotNull, isNull, like, or, sql } from "drizzle-orm";
import { closeDb, db } from "../../src/db";
import { addresses, boxes, discCopies, discIssues, discs, fees, paymentMethods, payments, plans, queueItems, rateLimits, rentalOrderLines, rentalOrders, subscriptions, titles, users } from "../../src/db/schema";
import { hashPassword } from "../../src/lib/auth/password";
import { planBySlug } from "../../src/lib/plans";
import type { BoxStatus, DiscCondition, FeeStatus } from "../../src/lib/rentals/types";

export const PASSWORD = "shelf-and-box-7";
const DAY = 86_400_000;
const today = new Date(`${process.argv[2] ?? "2027-03-10"}T18:00:00Z`);
const prefix = process.argv[3] ?? "";
const only = process.argv.slice(4);
const daysAgo = (days: number) => new Date(today.getTime() - days * DAY);
const home = { line1: "2240 N Farwell Ave", city: "Milwaukee", region: "WI", postalCode: "53202", country: "US" };

type BoxSetup = {
  status: BoxStatus; orders?: 1 | 2; size?: number; opened: number; shipped?: number; delivered?: number; scanned?: number; closed?: number;
  asked?: boolean; condition?: DiscCondition; service?: "ground" | "priority"; longNames?: boolean; damaged?: boolean;
  /** Real copies with a code, so staff can scan this box. */ copies?: boolean;
};
type MemberSetup = {
  name?: string; plan?: string; status?: "active" | "paused"; ending?: boolean; monthOver?: boolean; queue?: number; boxes?: BoxSetup[]; past?: number;
  cards?: "good" | "expired"; bothAddresses?: boolean; feeOn?: FeeStatus; declined?: boolean; role?: "staff";
};

const out = (delivered: number, more: Partial<BoxSetup> = {}): BoxSetup => ({ status: "delivered", opened: delivered + 6, shipped: delivered + 4, delivered, ...more });
const gold = "cinematic-gold";
const STATES: Record<string, MemberSetup> = {
  "no-plan": {},
  "no-plan-queue": { queue: 9 },
  "no-orders": { plan: gold },
  filling: { plan: gold, queue: 4 },
  "ready-1": { plan: gold, queue: 14, bothAddresses: true, cards: "good" },
  waiting: { plan: gold, queue: 4, boxes: [{ status: "open", orders: 1, opened: 1 }], cards: "good" },
  "waiting-ready": { plan: "masterpiece", queue: 12, boxes: [{ status: "open", orders: 1, size: 8, opened: 1 }] },
  asked: { plan: gold, queue: 2, boxes: [{ status: "open", orders: 1, opened: 2, asked: true }] },
  "box-ready": { plan: gold, queue: 5, boxes: [{ status: "ready", opened: 1, copies: true }], bothAddresses: true },
  packed: { plan: gold, queue: 5, boxes: [{ status: "packed", opened: 1, copies: true }], bothAddresses: true },
  shipped: { plan: gold, queue: 5, boxes: [{ status: "shipped", opened: 4, shipped: 1, service: "priority" }] },
  delivered: { plan: gold, queue: 5, boxes: [out(3, { damaged: true })], past: 3 },
  remind: { plan: gold, queue: 5, boxes: [out(17)] },
  overdue: { plan: gold, queue: 5, boxes: [out(24)] },
  "label-fee": { plan: gold, queue: 5, boxes: [out(30)], feeOn: "notified" },
  purchased: { plan: gold, queue: 5, boxes: [out(62)], feeOn: "charged" },
  returning: { plan: gold, queue: 5, boxes: [out(15, { status: "returning", scanned: 1, copies: true })] },
  "fee-pending": { plan: gold, boxes: [out(12)], feeOn: "pending" },
  "old-policy": { plan: gold, boxes: [out(75)] },
  paused: { plan: gold, status: "paused", queue: 8, past: 2 },
  "paused-over": { plan: gold, status: "paused", monthOver: true, queue: 8, cards: "good", declined: true },
  ending: { plan: "masterpiece", ending: true, boxes: [out(9, { size: 8 })], cards: "good" },
  unpaid: { plan: gold, monthOver: true, queue: 7, declined: true, cards: "expired" },
  "month-used": { plan: gold, queue: 3, boxes: [{ status: "closed", opened: 14, shipped: 12, delivered: 9, scanned: 4, closed: 1 }] },
  infinite: { plan: "infinite", queue: 20, boxes: [out(17, { size: 8 }), { status: "open", orders: 1, size: 8, opened: 1 }], past: 40, cards: "expired", bothAddresses: true },
  "long-names": {
    name: "Maximiliana Konstantinopolsky-Featherstonehaugh von Hohenzollern", plan: "masterpiece", queue: 3,
    boxes: [out(5, { size: 8, longNames: true })], past: 2, bothAddresses: true, cards: "good", feeOn: "failed", declined: true,
  },
  // Works in /staff.
  staff: { name: "Robin Staff", role: "staff" },
};

type Disc = { id: string; slug: string; name: string; format: typeof discs.$inferSelect.format };
let shelf: Disc[] = [];

async function main() {
  const url = new URL(process.env.DATABASE_URL ?? "postgres://missing");
  if (!["127.0.0.1", "localhost"].includes(url.hostname) || !/^\/choovie_[a-z]$/.test(url.pathname)) throw new Error("Only for a lane's own database on this machine.");
  const found = await db().select({ id: discs.id, slug: titles.slug, name: titles.name, season: titles.seasonNumber, number: titles.discNumber, format: discs.format }).from(discs).innerJoin(titles, eq(titles.id, discs.titleId)).where(eq(titles.comingSoon, false)).orderBy(titles.slug);
  shelf = found.map(({ season, number, ...disc }) => ({ ...disc, name: season ? `${disc.name}, Season ${season}, disc ${number ?? 1}` : disc.name }));
  // One disc per title, and mixed, so a box looks like a box.
  shelf = shelf.filter((disc, index) => shelf.findIndex((other) => other.slug === disc.slug) === index).sort((a, b) => a.slug.slice(2).localeCompare(b.slug.slice(2)));
  const missing = only.filter((state) => !STATES[state]);
  if (missing.length > 0 || !/^[a-z0-9-]*$/.test(prefix)) throw new Error(`No such state or prefix: ${missing.join(", ") || prefix}`);
  const states = Object.entries(STATES).filter(([state]) => only.length === 0 || only.includes(state));
  const emails = states.map(([state]) => `${prefix}${state}@example.com`);
  // new-...@example.com are the members that signed up on the page, by hand or in a browser test.
  const old = await db().select({ id: users.id }).from(users).where(only.length > 0 ? inArray(users.email, emails) : or(inArray(users.email, emails), like(users.email, "new-%@example.com"), prefix ? like(users.email, `${prefix}%@example.com`) : undefined));
  if (old.length > 0) {
    const ids = old.map((row) => row.id);
    // A copy that is back can be in the next box already, so it stays as it is.
    const used = await db().select({ id: rentalOrderLines.copyId }).from(rentalOrderLines).innerJoin(rentalOrders, eq(rentalOrders.id, rentalOrderLines.orderId)).where(and(inArray(rentalOrders.memberId, ids), isNotNull(rentalOrderLines.copyId), isNull(rentalOrderLines.checkedInAt)));
    for (const table of [queueItems, subscriptions]) await db().delete(table).where(inArray(table.userId, ids));
    await db().delete(discIssues).where(inArray(discIssues.memberId, ids));
    await db().delete(fees).where(inArray(fees.memberId, ids));
    await db().delete(rentalOrders).where(inArray(rentalOrders.memberId, ids));
    await db().delete(users).where(inArray(users.id, ids));
    if (used.length > 0) await db().update(discCopies).set({ status: "available" }).where(inArray(discCopies.id, used.map((row) => row.id!)));
  }
  // A new member has no used-up login tries. A full run also forgets what all visitors of this computer used up together.
  await db().delete(rateLimits).where(or(...emails.map((email) => like(rateLimits.key, `login%:${email}`)), only.length > 0 ? undefined : or(like(rateLimits.key, "login-ip:%"), like(rateLimits.key, "register:%"))));
  const passwordHash = await hashPassword(PASSWORD);
  for (const [state, setup] of states) await addMember(`${prefix}${state}`, setup, passwordHash);
  console.log(`${emails.length} members ready. Password: ${PASSWORD}`);
}

async function addMember(state: string, setup: MemberSetup, passwordHash: string) {
  const name = setup.name ?? "Ada Lindqvist";
  const [member] = await db().insert(users).values({ email: `${state}@example.com`, username: state, name, passwordHash, role: setup.role ?? "member" }).returning({ id: users.id });
  const memberId = member!.id;
  const plan = planBySlug(setup.plan);
  if (plan) {
    const [row] = await db().select({ id: plans.id }).from(plans).where(eq(plans.slug, plan.slug));
    const start = daysAgo(setup.monthOver ? 40 : 15);
    await db().insert(subscriptions).values({
      userId: memberId, planId: row!.id, status: setup.status ?? "active", gateway: "preview", cancelAtPeriodEnd: setup.ending ?? false,
      currentPeriodStart: start, currentPeriodEnd: new Date(start.getTime() + 31 * DAY), ordersCountedFrom: start, createdAt: daysAgo(200),
    });
    for (let month = 0; month < 4; month += 1) await pay(memberId, `${plan.name}, ${month === 3 ? "first" : "new"} month`, plan.priceCents, "succeeded", 15 + month * 30);
    if (setup.declined) await pay(memberId, `${plan.name}, new month`, plan.priceCents, "failed", 1);
  }
  for (const [index, disc] of shelf.slice(5, 5 + (setup.queue ?? 0)).entries()) await db().insert(queueItems).values({ userId: memberId, discId: disc.id, position: index + 1 });
  for (const box of setup.boxes ?? []) await addBox(memberId, setup, box, 0);
  for (let index = 0; index < (setup.past ?? 0); index += 1) {
    const closed = 20 + index * 31;
    await addBox(memberId, setup, { status: "closed", opened: closed + 28, shipped: closed + 26, delivered: closed + 22, scanned: closed + 3, closed, size: plan?.atATime, condition: index === 2 ? "purchased" : "ok" }, index);
  }
  if (setup.bothAddresses || setup.cards) await db().insert(addresses).values({ userId: memberId, kind: "shipping", fullName: name, ...home, line2: "Unit 4", phone: "414 555 0142" });
  if (setup.bothAddresses) await db().insert(addresses).values({ userId: memberId, kind: "billing", fullName: name, ...home });
  if (setup.cards) {
    const expYear = setup.cards === "expired" ? 2027 : 2029;
    await db().insert(paymentMethods).values([
      { userId: memberId, stripePaymentMethodId: `pm_dev_${randomUUID()}`, brand: "visa", last4: "4242", expMonth: 2, expYear, isDefault: true },
      { userId: memberId, stripePaymentMethodId: `pm_dev_${randomUUID()}`, brand: "amex", last4: "0005", expMonth: 11, expYear: 2028 },
    ]);
  }
}

const pay = (memberId: string, description: string, amountCents: number, status: "succeeded" | "failed", days: number) =>
  db().insert(payments).values({ memberId, purpose: "subscription", description, amountCents, status, gateway: "preview", idempotencyKey: `dev:${randomUUID()}`, createdAt: daysAgo(days) });

const LONG = "The Lord of the Rings: The Return of the King, Extended Edition, 25th Anniversary Remaster, Season 2, disc 14";

async function addBox(memberId: string, member: MemberSetup, setup: BoxSetup, turn: number) {
  const { size = 6, orders = 2 } = setup;
  const at = (days: number | undefined) => (days === undefined ? null : daysAgo(days));
  const [box] = await db().insert(boxes).values({
    memberId, status: setup.status, planSlug: member.plan ?? gold, discsPerOrder: size, service: setup.service ?? "ground",
    openedAt: daysAgo(setup.opened), readyAt: orders === 2 ? daysAgo(Math.max(setup.shipped ?? 0, setup.opened - 1)) : null, packedAt: at(setup.shipped), shippedAt: at(setup.shipped),
    trackingNumber: setup.shipped === undefined ? null : "9400111899223197428490", deliveredAt: at(setup.delivered), returnScannedAt: at(setup.scanned),
    returnTrackingNumber: setup.scanned === undefined ? null : "9202090153540071649801", closedAt: at(setup.closed), singleRequestedAt: setup.asked ? daysAgo(1) : null,
  }).returning({ id: boxes.id, number: boxes.number });
  const lines: string[] = [];
  // Boxes with real copies hold discs that have a few to spare, so many of them can stand side by side.
  const from = setup.copies ? await wellStocked() : shelf.slice(20 + turn * 5);
  for (let slot = 1; slot <= orders; slot += 1) {
    const [order] = await db().insert(rentalOrders).values({
      memberId, idempotencyKey: randomUUID(), boxId: box!.id, slot, billing: home, delivery: home,
      createdAt: daysAgo(Math.max(setup.opened - (slot - 1), 0)),
    }).returning({ id: rentalOrders.id });
    const picked = Array.from({ length: size }, (_, index) => from[(slot - 1) * size + index]!);
    const rows = picked.map((disc, index) => ({
      orderId: order!.id, lineId: randomUUID(), slug: disc.slug, title: setup.longNames && index < 2 ? LONG : disc.name, format: disc.format, discId: disc.id,
      ...(setup.status === "closed" ? { checkedInAt: at(setup.closed), condition: setup.condition ?? ("ok" as const) } : {}),
    }));
    await db().insert(rentalOrderLines).values(rows);
    if (setup.copies) for (const row of rows) await giveCopy(row.lineId, row.discId, ["ready", "packed"].includes(setup.status), setup.status === "packed");
    lines.push(...rows.map((row) => row.lineId));
  }
  if (setup.damaged) await db().insert(discIssues).values({ memberId, lineId: lines[1]!, note: "Freezes in chapter 7", reportedAt: daysAgo(1) });
  if (member.feeOn && setup.status === "delivered") {
    const charged = member.feeOn === "charged";
    await db().insert(fees).values({
      memberId, boxId: box!.id, amountCents: 700, status: member.feeOn,
      ...(member.feeOn === "pending"
        ? { kind: "damage" as const, subject: `line:${lines[0]!}`, reason: `Came back damaged: ${shelf[20]!.name}` }
        : { kind: "label" as const, subject: `box:${box!.id}`, reason: `New return label for box ${box!.number}` }),
      createdAt: daysAgo(3), notifiedAt: daysAgo(3), chargedAt: charged ? daysAgo(1) : null,
    });
  }
}

async function wellStocked(): Promise<Disc[]> {
  const rows = await db().select({ id: discCopies.discId }).from(discCopies).where(eq(discCopies.status, "available")).groupBy(discCopies.discId).having(sql`count(*) > 2`);
  const ids = new Set(rows.map((row) => row.id));
  const stocked = shelf.filter((disc) => ids.has(disc.id));
  // Browser tests run side by side: each starts somewhere else, so they don't all take the last copy of the same disc.
  const start = prefix ? Math.floor(Math.random() * stocked.length) : 0;
  return [...stocked.slice(start), ...stocked.slice(0, start)];
}

async function giveCopy(lineId: string, discId: string, inHouse: boolean, packed: boolean) {
  // Two of these scripts at the same time never give out the same copy.
  const copy = await db().transaction(async (tx) => {
    const [free] = await tx.select({ id: discCopies.id }).from(discCopies).where(and(eq(discCopies.discId, discId), eq(discCopies.status, "available"))).limit(1).for("update", { skipLocked: true });
    if (free) await tx.update(discCopies).set({ status: inHouse ? "reserved" : "out" }).where(eq(discCopies.id, free.id));
    return free;
  });
  if (!copy) throw new Error("No copy of a disc is left for this box. Run the script again for the members who have them.");
  await db().update(rentalOrderLines).set({ copyId: copy.id, ...(packed ? { packedAt: today } : {}) }).where(eq(rentalOrderLines.lineId, lineId));
}

main().catch((error: unknown) => { console.error(error); process.exitCode = 1; }).finally(closeDb);
