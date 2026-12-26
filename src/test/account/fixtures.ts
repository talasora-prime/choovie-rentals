import { planBySlug, type Plan } from "@/lib/plans";
import { decidePlacement, isLiveBox, returnView } from "@/lib/rentals/rules";
import type { BoxDisc, BoxView, LiveSubscription, RentalState } from "@/lib/rentals/state";

export const TODAY = new Date("2027-03-10T18:00:00Z");
export const daysAgo = (days: number) => new Date(TODAY.getTime() - days * 86_400_000);
export const gold = planBySlug("cinematic-gold")!;

export const disc = (id: string, more: Partial<BoxDisc> = {}): BoxDisc => ({ lineId: id, slug: id, name: `Film ${id}`, format: "Blu-Ray", posterKey: null, posterColor: null, code: null, checkedInAt: null, condition: null, ...more });

/** A box as the server reads it. The return stage comes from the real rules. */
export function box({ orders = 2, size = 6, lastArrivalAt = null, ...more }: Partial<Omit<BoxView, "orders" | "returns">> & { orders?: 1 | 2; size?: number; lastArrivalAt?: Date | null } = {}): BoxView {
  const row = {
    id: "box-1", number: 12, memberId: "member-1", status: "open" as const, planSlug: "cinematic-gold", ordersNeeded: 2, discsPerOrder: size, shipSingle: false, singleRequestedAt: null, service: "ground" as const,
    trackingNumber: null, returnTrackingNumber: null, openedAt: daysAgo(40), readyAt: null, packedAt: null, shippedAt: null, deliveredAt: null, returnScannedAt: null, closedAt: null, ...more,
  };
  return {
    ...row,
    orders: Array.from({ length: orders }, (_, index) => ({ id: `order-${index + 1}`, slot: index + 1, placedAt: daysAgo(40 - index), discs: Array.from({ length: size }, (_, place) => disc(`${index + 1}-${place + 1}`)) })),
    returns: returnView({ ...row, lastArrivalAt }, TODAY),
  };
}
export const outFor = (days: number, more: Parameters<typeof box>[0] = {}) => box({ status: "delivered", shippedAt: daysAgo(days + 3), deliveredAt: daysAgo(days), trackingNumber: "9400111899223197428490", ...more });

export function rentals({ plan = gold, boxes = [], used = 0, ...more }: { plan?: Plan | null; boxes?: BoxView[]; used?: number } & Partial<Omit<LiveSubscription, "plan">> = {}): RentalState {
  const live = boxes.filter((item) => isLiveBox(item.status));
  const subscription: LiveSubscription | null = plan && { id: "sub-1", status: "active", plan, periodStart: daysAgo(14), periodEnd: new Date("2027-03-26T18:00:00Z"), cancelAtPeriodEnd: false, countedFrom: daysAgo(14), gateway: "preview", ...more };
  return {
    subscription, live, ordersUsed: used, ordersLeft: (plan?.ordersPerMonth ?? 0) - used, boxesAllowed: 1, shippingPaused: live.some((item) => item.returns.pausesShipping),
    next: decidePlacement({ plan, subscriptionStatus: subscription?.status ?? null, ordersThisMonth: used, liveBoxes: live.map((item) => ({ ...item, ordersPlaced: item.orders.length })) }),
  };
}
