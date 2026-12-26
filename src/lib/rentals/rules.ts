// The rental rules of docs/WORKFLOW.md as plain functions. No database and no clock in here.
import { shopDay, shopDayAfter, shopDaysBetween } from "@/lib/clock";
import type { Plan } from "@/lib/plans";
import { LIVE_BOX_STATUSES, type BoxStatus } from "./types";

export const ORDERS_PER_BOX = 2;

/** The return window covers orders shipped on or after this Milwaukee day. Earlier orders have no due date. */
export const RETURN_WINDOW_STARTS = "2027-01-01";

export const REMINDER_DAY = 16;
export const RETURN_DAY = 21;
export const LABEL_FEE_DAY = 28;
export const PURCHASE_DAY = 60;
export const LABEL_FEE_CENTS = 700;

/** A fee is charged at the earliest this long after its email went out. */
export const NOTICE_HOURS = 24;

export function boxesPerMonth(plan: Pick<Plan, "ordersPerMonth">): number {
  return plan.ordersPerMonth / ORDERS_PER_BOX;
}

export function isLiveBox(status: BoxStatus): boolean {
  return (LIVE_BOX_STATUSES as readonly BoxStatus[]).includes(status);
}

export type ReturnFacts = {
  shippedAt: Date | null;
  deliveredAt: Date | null;
  returnScannedAt: Date | null;
  /** The last check-in of a disc of this box. Lost discs don't count. */
  lastArrivalAt: Date | null;
  closedAt: Date | null;
};

/**
 * none: nothing to return yet, or the old policy without a due date.
 * out: enjoy the discs. remind: day 16 to 21. overdue: past day 21, new shipments pause.
 * label_fee: day 28 without a scan. purchase: day 60 and not received.
 * coming_back: USPS scanned the return. done: checked in.
 * A box that is partly back goes through the same days for the discs that are still out, without a second label fee.
 */
export type ReturnStage = "none" | "out" | "remind" | "overdue" | "label_fee" | "purchase" | "coming_back" | "done";

export type ReturnView = {
  stage: ReturnStage;
  /** False for boxes shipped before the return window existed. */
  hasWindow: boolean;
  /** Calendar days since USPS confirmed delivery. */
  daysOut: number | null;
  /** YYYY-MM-DD in Milwaukee. */
  dueDay: string | null;
  daysLeft: number | null;
  /** New shipments to this member wait. */
  pausesShipping: boolean;
  /** Some discs are checked in, others are still out and not on their way. */
  partlyBack: boolean;
};

export function returnView(box: ReturnFacts, at: Date): ReturnView {
  const hasWindow = Boolean(box.shippedAt && shopDay(box.shippedAt) >= RETURN_WINDOW_STARTS);
  const daysOut = box.deliveredAt ? shopDaysBetween(box.deliveredAt, at) : null;
  const dueDay = hasWindow && box.deliveredAt ? shopDayAfter(box.deliveredAt, RETURN_DAY) : null;
  const daysLeft = dueDay && daysOut !== null ? RETURN_DAY - daysOut : null;
  // A USPS scan after the last check-in is a second package, with the rest.
  const partlyBack = Boolean(!box.closedAt && box.lastArrivalAt && !(box.returnScannedAt && box.returnScannedAt > box.lastArrivalAt));
  const view = (stage: ReturnStage, pausesShipping = false): ReturnView => ({ stage, hasWindow, daysOut, dueDay, daysLeft, pausesShipping, partlyBack });
  if (box.closedAt) return view("done");
  if (box.returnScannedAt && !partlyBack) return view("coming_back");
  if (daysOut === null) return view("none");
  if (!hasWindow) return view("none");
  if (daysOut >= PURCHASE_DAY) return view("purchase", true);
  if (daysOut >= LABEL_FEE_DAY && !partlyBack) return view("label_fee", true);
  if (daysOut > RETURN_DAY) return view("overdue", true);
  if (daysOut >= REMINDER_DAY) return view("remind");
  return view("out");
}

export type PlacementInput = {
  /** Null without a live subscription. */
  plan: Pick<Plan, "ordersPerMonth" | "atATime"> | null;
  subscriptionStatus: "active" | "paused" | "cancelled" | null;
  /** Orders already placed in this paid month. */
  ordersThisMonth: number;
  /** Boxes that are not closed or cancelled, oldest first. */
  liveBoxes: { id: string; status: BoxStatus; ordersNeeded: number; ordersPlaced: number; discsPerOrder: number }[];
};

export type Placement =
  | { ok: true; joinBoxId: string | null; slot: 1 | 2; discsPerOrder: number }
  | { ok: false; code: "no_plan" | "plan_paused" | "month_used" | "boxes_out"; message: string };

/** Where the next order goes, or why it has to wait. */
export function decidePlacement(input: PlacementInput): Placement {
  if (input.subscriptionStatus === "paused") {
    return { ok: false, code: "plan_paused", message: "Your plan is paused. Resume it to place an order." };
  }
  if (!input.plan || input.subscriptionStatus !== "active") {
    return { ok: false, code: "no_plan", message: "Choose a plan to place an order." };
  }
  if (input.ordersThisMonth >= input.plan.ordersPerMonth) {
    return { ok: false, code: "month_used", message: "You have used all orders of this month. Your new orders open when your plan renews." };
  }
  const open = input.liveBoxes.find((box) => box.status === "open" && box.ordersPlaced < box.ordersNeeded);
  if (open) return { ok: true, joinBoxId: open.id, slot: open.ordersPlaced === 0 ? 1 : 2, discsPerOrder: open.discsPerOrder };
  if (input.liveBoxes.length >= boxesPerMonth(input.plan)) {
    return { ok: false, code: "boxes_out", message: "Your next box opens when the discs you have are back with us and checked in." };
  }
  return { ok: true, joinBoxId: null, slot: 1, discsPerOrder: input.plan.atATime };
}

/** Moves staff and jobs may make. Anything else is refused. */
export const BOX_MOVES: Record<BoxStatus, readonly BoxStatus[]> = {
  open: ["ready", "cancelled"],
  ready: ["packed", "cancelled"],
  packed: ["ready", "shipped"],
  shipped: ["delivered", "returning"],
  delivered: ["returning", "closed"],
  returning: ["closed"],
  closed: [],
  cancelled: [],
};

export function canMoveBox(from: BoxStatus, to: BoxStatus): boolean {
  return BOX_MOVES[from].includes(to);
}
