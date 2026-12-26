// What a member has right now: plan, month, boxes and discs. Read only. Used by the queue, cart, account and staff pages.
import { and, asc, count, desc, eq, gte, inArray } from "drizzle-orm";
import { db } from "@/db";
import { boxes, discCopies, plans as planRows, rentalOrderLines, rentalOrders, subscriptions, titles } from "@/db/schema";
import type { DiscFormat } from "@/lib/catalog/types";
import { now } from "@/lib/clock";
import { planBySlug, type Plan } from "@/lib/plans";
import { lastArrival } from "./arrivals";
import { boxesPerMonth, decidePlacement, returnView, type Placement, type ReturnView } from "./rules";
import { LIVE_BOX_STATUSES, type BoxStatus, type DiscCondition } from "./types";

type Reader = Pick<ReturnType<typeof db>, "select">;

export type BoxDisc = {
  lineId: string;
  slug: string;
  name: string;
  format: DiscFormat;
  posterKey: string | null;
  posterColor: string | null;
  code: string | null;
  checkedInAt: Date | null;
  condition: DiscCondition | null;
};

export type BoxOrder = { id: string; slot: number; placedAt: Date; discs: BoxDisc[] };

export type BoxView = {
  id: string;
  number: number;
  memberId: string;
  status: BoxStatus;
  planSlug: string;
  ordersNeeded: number;
  discsPerOrder: number;
  shipSingle: boolean;
  singleRequestedAt: Date | null;
  service: "ground" | "priority";
  trackingNumber: string | null;
  returnTrackingNumber: string | null;
  openedAt: Date;
  readyAt: Date | null;
  packedAt: Date | null;
  shippedAt: Date | null;
  deliveredAt: Date | null;
  returnScannedAt: Date | null;
  closedAt: Date | null;
  orders: BoxOrder[];
  returns: ReturnView;
};

export type LiveSubscription = {
  id: string;
  status: "active" | "paused";
  plan: Plan;
  periodStart: Date | null;
  periodEnd: Date | null;
  cancelAtPeriodEnd: boolean;
  countedFrom: Date | null;
  gateway: string;
};

export type RentalState = {
  subscription: LiveSubscription | null;
  ordersUsed: number;
  ordersLeft: number;
  boxesAllowed: number;
  /** Boxes the member has not finished with, oldest first. */
  live: BoxView[];
  /** Where the next order goes, or the reason it must wait. */
  next: Placement;
  /** A box past its return date holds back new shipments. */
  shippingPaused: boolean;
};

export async function readLiveSubscription(memberId: string, reader: Reader = db()): Promise<LiveSubscription | null> {
  const [row] = await reader
    .select({ sub: subscriptions, slug: planRows.slug })
    .from(subscriptions)
    .innerJoin(planRows, eq(subscriptions.planId, planRows.id))
    .where(and(eq(subscriptions.userId, memberId), inArray(subscriptions.status, ["active", "paused"])))
    .orderBy(desc(subscriptions.createdAt))
    .limit(1);
  const plan = planBySlug(row?.slug);
  if (!row || !plan) return null;
  return {
    id: row.sub.id,
    status: row.sub.status as "active" | "paused",
    plan,
    periodStart: row.sub.currentPeriodStart,
    periodEnd: row.sub.currentPeriodEnd,
    cancelAtPeriodEnd: row.sub.cancelAtPeriodEnd,
    countedFrom: row.sub.ordersCountedFrom ?? row.sub.currentPeriodStart,
    gateway: row.sub.gateway,
  };
}

/** Load boxes with their orders and discs, in the order of `ids`. */
export async function loadBoxes(ids: string[], at: Date = now(), reader: Reader = db()): Promise<BoxView[]> {
  if (ids.length === 0) return [];
  const rows = await reader.select({ row: boxes, lastArrivalAt: lastArrival }).from(boxes).where(inArray(boxes.id, ids));
  const lines = await reader
    .select({
      boxId: rentalOrders.boxId,
      orderId: rentalOrders.id,
      slot: rentalOrders.slot,
      placedAt: rentalOrders.createdAt,
      lineId: rentalOrderLines.lineId,
      slug: rentalOrderLines.slug,
      name: rentalOrderLines.title,
      format: rentalOrderLines.format,
      checkedInAt: rentalOrderLines.checkedInAt,
      condition: rentalOrderLines.condition,
      posterKey: titles.posterKey,
      posterColor: titles.posterColor,
      code: discCopies.code,
    })
    .from(rentalOrders)
    .innerJoin(rentalOrderLines, eq(rentalOrderLines.orderId, rentalOrders.id))
    .leftJoin(titles, eq(titles.slug, rentalOrderLines.slug))
    .leftJoin(discCopies, eq(discCopies.id, rentalOrderLines.copyId))
    .where(and(inArray(rentalOrders.boxId, ids), eq(rentalOrders.status, "placed")))
    .orderBy(asc(rentalOrders.slot), asc(rentalOrderLines.title));
  const byBox = new Map<string, Map<string, BoxOrder>>();
  for (const { boxId, orderId, slot, placedAt, ...disc } of lines) {
    const orders = byBox.get(boxId!) ?? new Map<string, BoxOrder>();
    byBox.set(boxId!, orders);
    const order = orders.get(orderId) ?? { id: orderId, slot: slot ?? 1, placedAt, discs: [] };
    orders.set(orderId, order);
    order.discs.push(disc);
  }
  const views = new Map(
    rows.map(({ row, lastArrivalAt }) => [
      row.id,
      { ...row, service: row.service === "priority" ? "priority" : "ground", orders: [...(byBox.get(row.id)?.values() ?? [])], returns: returnView({ ...row, lastArrivalAt }, at) } satisfies BoxView,
    ]),
  );
  return ids.flatMap((id) => views.get(id) ?? []);
}

export async function readRentalState(memberId: string, at: Date = now(), reader: Reader = db()): Promise<RentalState> {
  const subscription = await readLiveSubscription(memberId, reader);
  const liveIds = await reader
    .select({ id: boxes.id })
    .from(boxes)
    .where(and(eq(boxes.memberId, memberId), inArray(boxes.status, [...LIVE_BOX_STATUSES])))
    .orderBy(asc(boxes.openedAt), asc(boxes.number));
  const live = await loadBoxes(liveIds.map((row) => row.id), at, reader);
  const [used] = await reader
    .select({ n: count() })
    .from(rentalOrders)
    .where(
      and(
        eq(rentalOrders.memberId, memberId),
        eq(rentalOrders.status, "placed"),
        subscription?.countedFrom ? gte(rentalOrders.createdAt, subscription.countedFrom) : undefined,
      ),
    );
  const ordersUsed = used?.n ?? 0;
  return {
    subscription,
    ordersUsed,
    ordersLeft: subscription ? Math.max(0, subscription.plan.ordersPerMonth - ordersUsed) : 0,
    boxesAllowed: subscription ? boxesPerMonth(subscription.plan) : 0,
    live,
    next: decidePlacement({
      plan: subscription?.plan ?? null,
      subscriptionStatus: subscription?.status ?? null,
      ordersThisMonth: ordersUsed,
      liveBoxes: live.map((box) => ({ id: box.id, status: box.status, ordersNeeded: box.ordersNeeded, ordersPlaced: box.orders.length, discsPerOrder: box.discsPerOrder })),
    }),
    shippingPaused: live.some((box) => box.returns.pausesShipping),
  };
}

/** Finished boxes, newest first. */
export async function pastBoxes(memberId: string, limit = 24): Promise<BoxView[]> {
  const ids = await db()
    .select({ id: boxes.id })
    .from(boxes)
    .where(and(eq(boxes.memberId, memberId), eq(boxes.status, "closed")))
    .orderBy(desc(boxes.closedAt))
    .limit(limit);
  return loadBoxes(ids.map((row) => row.id));
}
