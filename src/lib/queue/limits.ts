import type { Plan } from "@/lib/plans";
import { groupIntoOrders } from "./order";

/** Two orders leave together. This is the shipping rule, not a plan column. */
export const ORDERS_PER_BATCH = 2;

export type QueueLimits = {
  maxTitles: number;
  discsPerOrder: number;
  ordersPerMonth: number;
  ordersPerBatch: number;
};

export function limitsForPlan(plan: Plan): QueueLimits {
  return {
    maxTitles: plan.discsPerMonth,
    discsPerOrder: plan.atATime,
    ordersPerMonth: plan.ordersPerMonth,
    ordersPerBatch: ORDERS_PER_BATCH,
  };
}

export type ShipmentOrder<T> = { order: number; titles: T[] };
export type ShipmentBatch<T> = { batch: number; orders: ShipmentOrder<T>[] };

/** The first order is the next shipment. Each batch holds `ordersPerBatch` orders. */
export function shipmentGroups<T>(items: readonly T[], limits: QueueLimits): ShipmentBatch<T>[] {
  const orders = groupIntoOrders(items, limits.discsPerOrder).map((titles, index) => ({
    order: index + 1,
    titles,
  }));
  const batches: ShipmentBatch<T>[] = [];
  for (let index = 0; index < orders.length; index += limits.ordersPerBatch) {
    batches.push({ batch: batches.length + 1, orders: orders.slice(index, index + limits.ordersPerBatch) });
  }
  return batches;
}
