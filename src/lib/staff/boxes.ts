// What the staff pages read about boxes. Changes are in src/lib/rentals/fulfilment.ts.
import { and, asc, count, countDistinct, desc, eq, ilike, inArray, isNotNull, isNull, ne, notInArray, or, sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { auditLog, boxes, discCopies, discIssues, emailOutbox, fees, jobRuns, rentalOrderLines, rentalOrders, subscriptions, users } from "@/db/schema";
import type { DiscFormat } from "@/lib/catalog/types";
import { now, shopDay } from "@/lib/clock";
import { planBySlug } from "@/lib/plans";
import { lastArrival, partlyBack } from "@/lib/rentals/arrivals";
import { normalizeDiscCode } from "@/lib/rentals/codes";
import { normalizeTracking } from "@/lib/rentals/fulfilment";
import { dailyIsLate, RENEWAL_TRIES } from "@/lib/rentals/jobs";
import { LABEL_FEE_DAY, PURCHASE_DAY, RETURN_DAY, RETURN_WINDOW_STARTS, returnView, type ReturnView } from "@/lib/rentals/rules";
import { readRentalState } from "@/lib/rentals/state";
import { boxItems, isId, replacementsDue, type BoxItem, type ReplacementDue } from "./box-tx";
import { contains, PAGE_SIZE, toPage, type Page } from "./paging";

export const BOX_VIEWS = ["ready", "packed", "waiting", "out", "overdue", "missing", "returning", "closed"] as const;
export type BoxListView = (typeof BOX_VIEWS)[number];

const day = (column: SQL | typeof boxes.deliveredAt | typeof boxes.shippedAt) => sql`(${column} at time zone 'America/Chicago')::date`;

/** Delivered at least `days` Milwaukee days ago, under the return rules. The same answer as returnView, but in SQL. */
const outFor = (days: number, at: Date) => sql`${day(boxes.shippedAt)} >= ${RETURN_WINDOW_STARTS}::date and ${day(boxes.deliveredAt)} <= ${shopDay(at)}::date - ${days}::int`;

/** The whole box, or discs that were missing from its return. */
const overdue = (at: Date) => and(or(and(eq(boxes.status, "delivered"), isNull(boxes.returnScannedAt)), partlyBack()), outFor(RETURN_DAY + 1, at))!;
/** The package is on its way: nothing of it is here yet. */
const comingBack = and(eq(boxes.status, "returning"), sql`not ${partlyBack()}`)!;
/** Scanned by USPS, but not here by day 60: staff decide. */
const lostReturn = (at: Date) => and(comingBack, outFor(PURCHASE_DAY, at))!;

const WHERE: Record<BoxListView, (at: Date) => SQL> = {
  ready: () => eq(boxes.status, "ready"),
  packed: () => eq(boxes.status, "packed"),
  waiting: () => eq(boxes.status, "open"),
  out: () => inArray(boxes.status, ["shipped", "delivered"]),
  overdue,
  missing: () => partlyBack(),
  returning: () => comingBack,
  closed: () => inArray(boxes.status, ["closed", "cancelled"]),
};
const ORDER: Record<BoxListView, SQL[]> = {
  // Paid Priority Mail first, then the longest wait.
  ready: [sql`${boxes.service} = 'priority' desc`, asc(boxes.readyAt), asc(boxes.number)],
  packed: [sql`${boxes.service} = 'priority' desc`, asc(boxes.packedAt), asc(boxes.number)],
  waiting: [sql`${boxes.singleRequestedAt} asc nulls last`, asc(boxes.openedAt)],
  out: [sql`${boxes.deliveredAt} asc nulls first`, asc(boxes.shippedAt)],
  overdue: [asc(boxes.deliveredAt), asc(boxes.number)],
  missing: [sql`${boxes.deliveredAt} asc nulls first`, asc(boxes.number)],
  returning: [asc(boxes.returnScannedAt), asc(boxes.number)],
  closed: [desc(boxes.closedAt), desc(boxes.number)],
};

/** Another box of this member is past its return date. */
const memberPaused = (at: Date) => sql<boolean>`exists (select 1 from boxes late where late.member_id = boxes.member_id and ((late.status = 'delivered' and late.return_scanned_at is null) or ${partlyBack("late")})
  and (late.shipped_at at time zone 'America/Chicago')::date >= ${RETURN_WINDOW_STARTS}::date and (late.delivered_at at time zone 'America/Chicago')::date < ${shopDay(at)}::date - ${RETURN_DAY}::int)`;

export type BoxRow = {
  id: string; number: number; status: string; memberId: string; member: string; email: string; plan: string; service: string;
  orders: number; discs: number; packed: number; settled: number;
  singleRequestedAt: Date | null; shipSingle: boolean; openedAt: Date; readyAt: Date | null; packedAt: Date | null; shippedAt: Date | null; deliveredAt: Date | null; returnScannedAt: Date | null; closedAt: Date | null;
  trackingNumber: string | null;
  returns: ReturnView;
  /** Another box of this member is past its return date. */
  paused: boolean;
};

export async function listBoxes(view: BoxListView, q: string, page: number, at: Date = now()): Promise<Page<BoxRow>> {
  const where = and(WHERE[view](at), q ? boxSearch(q) : undefined);
  const lines = (condition: SQL) =>
    sql<number>`(select count(*) from ${rentalOrderLines} l join ${rentalOrders} o on o.id = l.order_id where o.box_id = ${boxes.id} and o.status = 'placed' and ${condition})`.mapWith(Number);
  const rows = await db()
    .select({
      box: boxes, lastArrivalAt: lastArrival, name: users.name, username: users.username, email: users.email,
      orders: sql<number>`(select count(*) from ${rentalOrders} o where o.box_id = ${boxes.id} and o.status = 'placed')`.mapWith(Number),
      discs: lines(sql`true`), packed: lines(sql`l.packed_at is not null`), settled: lines(sql`l.condition is not null`),
      paused: memberPaused(at),
    })
    .from(boxes)
    .innerJoin(users, eq(users.id, boxes.memberId))
    .where(where)
    .orderBy(...ORDER[view])
    .limit(PAGE_SIZE)
    .offset((page - 1) * PAGE_SIZE);
  const [total] = await db().select({ n: count() }).from(boxes).innerJoin(users, eq(users.id, boxes.memberId)).where(where);
  return toPage(
    rows.map(({ box, lastArrivalAt, name, username, ...rest }) => ({ ...box, ...rest, member: name?.trim() || username, plan: planBySlug(box.planSlug)?.name ?? box.planSlug, returns: returnView({ ...box, lastArrivalAt }, at) })),
    total?.n ?? 0,
    page,
  );
}

/** The box to take first from the list: the same one as its "Start" button. A box of a member whose shipping is paused only when there is no other. */
export async function firstBox(view: "ready" | "packed", at: Date = now()): Promise<number | null> {
  const [row] = await db().select({ number: boxes.number }).from(boxes).where(WHERE[view](at)).orderBy(memberPaused(at), ...ORDER[view]).limit(1);
  return row?.number ?? null;
}

/** Box number, member name or email. */
function boxSearch(q: string): SQL {
  const number = /^(?:box\s*)?#?(\d{1,9})$/i.exec(q)?.[1];
  return or(ilike(users.email, contains(q)), ilike(users.name, contains(q)), ilike(users.username, contains(q)), number ? eq(boxes.number, Number(number)) : undefined)!;
}

export async function countBoxes(at: Date = now()): Promise<Record<BoxListView, number>> {
  const columns = Object.fromEntries(BOX_VIEWS.map((view) => [view, sql<number>`count(*) filter (where ${WHERE[view](at)})`.mapWith(Number)])) as Record<BoxListView, SQL<number>>;
  const [row] = await db().select(columns).from(boxes);
  return row as Record<BoxListView, number>;
}

export type Today = Record<
  | "singleRequests" | "ready" | "priority" | "packed" | "arriving" | "newLabels" | "lostReturns" | "overdue" | "missing" | "returning" | "waiting" | "out"
  | "pendingFees" | "failedFees" | "failedEmails" | "openIssues",
  number
> & { job: { last: Date | null; late: boolean } };

/** Everything that waits for a person. */
export async function readToday(at: Date = now()): Promise<Today> {
  const n = (condition: SQL) => sql<number>`count(*) filter (where ${condition})`.mapWith(Number);
  const [[box], [fee], [mail], [issue], job] = await Promise.all([
    db()
      .select({
        singleRequests: n(sql`${boxes.status} = 'open' and ${boxes.singleRequestedAt} is not null`), priority: n(sql`${boxes.status} = 'ready' and ${boxes.service} = 'priority'`),
        ready: n(WHERE.ready(at)), packed: n(WHERE.packed(at)), waiting: n(WHERE.waiting(at)), out: n(WHERE.out(at)), overdue: n(overdue(at)), missing: n(WHERE.missing(at)), returning: n(WHERE.returning(at)),
        arriving: n(arriving(at)), newLabels: n(newLabel(at)), lostReturns: n(lostReturn(at)),
      })
      .from(boxes)
      .where(notInArray(boxes.status, ["closed", "cancelled"])),
    db().select({ pendingFees: n(eq(fees.status, "pending")), failedFees: n(eq(fees.status, "failed")) }).from(fees),
    db().select({ failedEmails: count() }).from(emailOutbox).where(eq(emailOutbox.status, "failed")),
    db().select({ openIssues: count() }).from(discIssues).where(eq(discIssues.status, "open")),
    dailyIsLate(at),
  ]);
  return { ...box!, ...fee!, ...mail!, ...issue!, job };
}

/** On its way long enough to have arrived. The 21 days only start when somebody marks the box as delivered. */
const arriving = (at: Date) => and(eq(boxes.status, "shipped"), sql`${day(boxes.shippedAt)} <= ${shopDay(at)}::date - 2`)!;

/** Day 28 has passed without a scan and nobody noted a new return label yet. */
const newLabel = (at: Date) => and(eq(boxes.status, "delivered"), isNull(boxes.returnScannedAt), isNull(boxes.returnTrackingNumber), outFor(LABEL_FEE_DAY, at))!;

export type ShortBox = { id: string; number: number; member: string; deliveredAt: Date | null };
export async function boxesFor(task: "newLabels" | "lostReturns", at: Date = now()): Promise<ShortBox[]> {
  const rows = await db()
    .select({ id: boxes.id, number: boxes.number, name: users.name, username: users.username, deliveredAt: boxes.deliveredAt })
    .from(boxes)
    .innerJoin(users, eq(users.id, boxes.memberId))
    .where(task === "newLabels" ? newLabel(at) : lostReturn(at))
    .orderBy(asc(boxes.deliveredAt))
    .limit(20);
  return rows.map(({ name, username, ...row }) => ({ ...row, member: name?.trim() || username }));
}

export type MissingRow = { id: string; number: number; memberId: string; member: string; returns: ReturnView; discs: { id: string; name: string; format: DiscFormat; code: string | null }[] };

/** Boxes that came back without all of their discs, with the discs that are missing. */
export async function boxesWithMissingDiscs(at: Date = now()): Promise<MissingRow[]> {
  const rows = await db()
    .select({ box: boxes, lastArrivalAt: lastArrival, name: users.name, username: users.username })
    .from(boxes)
    .innerJoin(users, eq(users.id, boxes.memberId))
    .where(partlyBack())
    .orderBy(...ORDER.missing)
    .limit(20);
  return Promise.all(rows.map(async ({ box, lastArrivalAt, name, username }) => ({
    id: box.id, number: box.number, memberId: box.memberId, member: name?.trim() || username, returns: returnView({ ...box, lastArrivalAt }, at),
    discs: (await boxItems(db(), box.id)).filter((item) => !item.settled).map(({ id, name: disc, format, code }) => ({ id, name: disc, format, code })),
  })));
}

export type StuckBox = { id: string; number: number; memberId: string; member: string; openedAt: Date; plan: "paused" | "ended" };

/** Order 1 waits for an order 2 that cannot come, because the plan is paused or has ended. */
export async function ordersWithoutPlan(): Promise<StuckBox[]> {
  const live = and(eq(subscriptions.userId, boxes.memberId), inArray(subscriptions.status, ["active", "paused"]));
  const rows = await db()
    .select({ id: boxes.id, number: boxes.number, memberId: boxes.memberId, name: users.name, username: users.username, openedAt: boxes.openedAt, status: subscriptions.status })
    .from(boxes)
    .innerJoin(users, eq(users.id, boxes.memberId))
    .leftJoin(subscriptions, live)
    .where(and(eq(boxes.status, "open"), or(isNull(subscriptions.id), eq(subscriptions.status, "paused")), sql`exists (select 1 from rental_orders o where o.box_id = boxes.id and o.status = 'placed')`))
    .orderBy(asc(boxes.openedAt))
    .limit(50);
  return rows.map(({ name, username, status, ...row }) => ({ ...row, member: name?.trim() || username, plan: status === "paused" ? "paused" : "ended" }));
}

/** Plans whose month is over and that could not be charged. */
export async function failedRenewals(at: Date = now()): Promise<{ memberId: string; member: string; tries: number; givenUp: boolean }[]> {
  const rows = await db()
    .select({ memberId: users.id, name: users.name, username: users.username, tries: countDistinct(sql`${auditLog.data} ->> 'paymentId'`) })
    .from(subscriptions)
    .innerJoin(users, eq(users.id, subscriptions.userId))
    // The daily job writes down every refusal with its payment and the month it was for.
    .innerJoin(auditLog, and(eq(auditLog.action, "plan.renewal_failed"), sql`${auditLog.entityId} = ${subscriptions.id}::text and (${auditLog.data} ->> 'month')::timestamp = ${subscriptions.currentPeriodEnd}`))
    .where(and(eq(subscriptions.status, "active"), sql`${subscriptions.currentPeriodEnd} <= ${at.toISOString()}::timestamp`))
    .groupBy(users.id)
    .limit(50);
  return rows.map(({ name, username, ...row }) => ({ ...row, member: name?.trim() || username, givenUp: row.tries >= RENEWAL_TRIES }));
}

/** What a scanner or a person types in the search box: a disc code, a box number or a tracking number. */
export async function findBox(typed: string): Promise<{ number: number } | { code: string } | null> {
  const text = typed.trim();
  const box = /^(?:box[\s-]*)?#?(\d{1,9})$/i.exec(text)?.[1];
  if (box) return (await db().select({ number: boxes.number }).from(boxes).where(eq(boxes.number, Number(box))))[0] ?? null;
  const tracking = normalizeTracking(text);
  if (tracking) return (await db().select({ number: boxes.number }).from(boxes).where(or(eq(boxes.trackingNumber, tracking), eq(boxes.returnTrackingNumber, tracking))).orderBy(desc(boxes.openedAt)).limit(1))[0] ?? null;
  const code = normalizeDiscCode(text);
  if (!code) return null;
  const [copy] = await db().select({ id: discCopies.id }).from(discCopies).where(eq(discCopies.code, code));
  if (!copy) return null;
  const [ordered] = await db()
    .select({ number: boxes.number })
    .from(rentalOrderLines)
    .innerJoin(rentalOrders, eq(rentalOrders.id, rentalOrderLines.orderId))
    .innerJoin(boxes, eq(boxes.id, rentalOrders.boxId))
    .where(and(eq(rentalOrderLines.copyId, copy.id), isNull(rentalOrderLines.condition), eq(rentalOrders.status, "placed")))
    .orderBy(desc(boxes.openedAt))
    .limit(1);
  const [extra] = ordered ? [] : await db().select({ number: boxes.number }).from(discIssues).innerJoin(boxes, eq(boxes.id, discIssues.replacementBoxId)).where(and(eq(discIssues.replacementCopyId, copy.id), eq(discIssues.status, "replacing"))).limit(1);
  return ordered ?? extra ?? { code };
}

export type Address = { fullName: string; line1: string; line2: string; city: string; region: string; postalCode: string };
const readAddress = (value: unknown): Address => {
  const from = (value ?? {}) as Record<string, unknown>;
  const text = (key: string) => (typeof from[key] === "string" ? (from[key] as string) : "");
  return { fullName: text("fullName"), line1: text("line1"), line2: text("line2"), city: text("city"), region: text("region"), postalCode: text("postalCode") };
};

function noteOf(billing: unknown): string {
  const { orderNotes } = (billing ?? {}) as Record<string, unknown>;
  return typeof orderNotes === "string" ? orderNotes : "";
}

export type BoxDetail = typeof boxes.$inferSelect & {
  member: { id: string; name: string; email: string };
  plan: string;
  items: BoxItem[];
  /** Order line id -> what the member reported. */
  issues: Record<string, string>;
  replacementsDue: ReplacementDue[];
  /** Copies of the same disc on the shelf, by disc id. */
  spares: Record<string, number>;
  /** `note` is what the member wrote at checkout. */
  orders: { id: string; slot: number; placedAt: Date; note: string }[];
  address: Address | null;
  /** The two orders of this box have different delivery addresses. */
  addressesDiffer: boolean;
  returns: ReturnView;
  /** Why no second order can join: null while the plan runs. */
  noOrder2: "paused" | "ended" | null;
  shippingPaused: boolean;
  fees: (typeof fees.$inferSelect)[];
  history: { id: string; action: string; at: Date; who: string | null; data: Record<string, unknown> }[];
};

export async function readBox(number: number, at: Date = now()): Promise<BoxDetail | null> {
  if (!Number.isInteger(number) || number < 1 || number > 2_000_000_000) return null;
  const [row] = await db().select({ box: boxes, lastArrivalAt: lastArrival, name: users.name, username: users.username, email: users.email }).from(boxes).innerJoin(users, eq(users.id, boxes.memberId)).where(eq(boxes.number, number));
  if (!row) return null;
  const { box } = row;
  const [items, orders, state, feeRows, history, issues] = await Promise.all([
    boxItems(db(), box.id),
    db().select().from(rentalOrders).where(and(eq(rentalOrders.boxId, box.id), eq(rentalOrders.status, "placed"))).orderBy(asc(rentalOrders.slot)),
    readRentalState(box.memberId, at),
    db().select().from(fees).where(eq(fees.boxId, box.id)).orderBy(desc(fees.createdAt)),
    db()
      .select({ id: auditLog.id, action: auditLog.action, at: auditLog.at, name: users.name, username: users.username, data: auditLog.data })
      .from(auditLog)
      .leftJoin(users, eq(users.id, auditLog.actorId))
      .where(and(eq(auditLog.entity, "box"), eq(auditLog.entityId, box.id)))
      .orderBy(desc(auditLog.at))
      .limit(100),
    db().select({ lineId: discIssues.lineId, note: discIssues.note }).from(discIssues).where(and(eq(discIssues.memberId, box.memberId), isNotNull(discIssues.lineId))),
  ]);
  const discIds = [...new Set(items.flatMap((item) => item.discId ?? []))];
  const spares = discIds.length
    ? await db().select({ discId: discCopies.discId, n: count() }).from(discCopies).where(and(inArray(discCopies.discId, discIds), eq(discCopies.status, "available"))).groupBy(discCopies.discId)
    : [];
  const addresses = orders.map((order) => readAddress(order.delivery));
  return {
    ...box,
    member: { id: box.memberId, name: row.name?.trim() || row.username, email: row.email },
    plan: planBySlug(box.planSlug)?.name ?? box.planSlug,
    items,
    issues: Object.fromEntries(issues.map((issue) => [issue.lineId, issue.note])),
    replacementsDue: box.status === "ready" || box.status === "open" ? await replacementsDue(db(), box.memberId) : [],
    spares: Object.fromEntries(spares.map((spare) => [spare.discId, spare.n])),
    orders: orders.map((order) => ({ id: order.id, slot: order.slot ?? 1, placedAt: order.createdAt, note: noteOf(order.billing) })),
    address: addresses.at(-1) ?? null,
    addressesDiffer: addresses.length > 1 && JSON.stringify(addresses[0]) !== JSON.stringify(addresses[1]),
    returns: returnView({ ...box, lastArrivalAt: row.lastArrivalAt }, at),
    noOrder2: box.status !== "open" || state.subscription?.status === "active" ? null : state.subscription ? "paused" : "ended",
    shippingPaused: state.shippingPaused,
    fees: feeRows,
    history: history.map(({ name, username, data, ...entry }) => ({ ...entry, who: name?.trim() || username, data: data as Record<string, unknown> })),
  };
}

export const boxNumberOf = async (id: string) => (isId(id) ? ((await db().select({ number: boxes.number }).from(boxes).where(eq(boxes.id, id)))[0]?.number ?? null) : null);

/** The box to work on after this one, in the order of the list. */
export async function nextBox(view: "ready" | "packed", after: string, at: Date = now()): Promise<number | null> {
  const [row] = await db().select({ number: boxes.number }).from(boxes).where(and(WHERE[view](at), ne(boxes.id, after))).orderBy(...ORDER[view]).limit(1);
  return row?.number ?? null;
}
