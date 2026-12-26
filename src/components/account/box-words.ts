// Which box is where, and what the member does next, in the words of docs/COPY.md. No database in here.
import type { BoxOrderView } from "@/components/ui/Box";
import { LABEL_FEE_CENTS, RETURN_DAY } from "@/lib/rentals/rules";
import type { BoxDisc, BoxView, RentalState } from "@/lib/rentals/state";
import { dollars } from "@/lib/plans";
import { SUPPORT_EMAIL } from "@/lib/support";
import { longDay, plural } from "./format";

export type Tone = "plain" | "good" | "warn" | "bad";
export type BoxWords = { label: string; text: string; tone: Tone };

/** The state of one box: a label for the heading and one sentence or two under it. */
export function boxWords(box: BoxView): BoxWords {
  const { stage, dueDay, daysLeft, hasWindow } = box.returns;
  if (box.status === "closed") return closedWords(box);
  if (box.status === "cancelled") return { label: "Cancelled", text: "This box was not sent.", tone: "plain" };
  if (box.returns.partlyBack) return missingWords(box);
  if (stage === "coming_back" || box.status === "returning") return { label: "Coming back", text: "USPS has your return. We'll email you when it's checked in.", tone: "good" };
  if (stage === "purchase") {
    return { label: "Counted as purchased", text: "We haven't received these discs. We'll charge the current replacement cost of each one. We email you first.", tone: "bad" };
  }
  if (stage === "label_fee") {
    return { label: "Return overdue", text: `We've seen no USPS scan. We'll email you a new return label and charge a ${dollars(LABEL_FEE_CENTS)} label fee. We email you before any charge.`, tone: "bad" };
  }
  if (stage === "overdue") {
    return { label: "Shipping paused", text: `Your return date was ${longDay(dueDay!)}. New boxes ship again when USPS scans your return.`, tone: "warn" };
  }
  if (box.status === "delivered") {
    if (!hasWindow) return { label: "With you", text: "This box follows the policy in effect when it shipped.", tone: "plain" };
    if (stage === "remind") return { label: `Return by ${longDay(dueDay!)}`, text: `${daysLeft === 0 ? "Today is the last day." : `${plural(daysLeft!, "day")} left.`} Use the same box and the return label inside.`, tone: "warn" };
    return { label: `Return by ${longDay(dueDay!)}`, text: "Mail your discs back by then. Use the same box and the return label inside.", tone: "plain" };
  }
  if (box.status === "shipped") {
    return { label: "Shipped", text: hasWindow ? `Your box is on its way. You have ${RETURN_DAY} days with your discs, counted from delivery.` : "Your box is on its way.", tone: "plain" };
  }
  if (box.status === "packed") return { label: "Packed", text: "Your box is packed and leaves with the next USPS pickup.", tone: "plain" };
  if (box.status === "ready") {
    const orders = box.shipSingle || box.ordersNeeded === 1 ? "We're shipping order 1 on its own." : "Both orders are in.";
    return { label: "Box ready", text: `${orders} We're getting your box ready to ship.`, tone: "plain" };
  }
  if (box.singleRequestedAt) return { label: "You asked us to ship order 1", text: "We'll email you once we've looked at it.", tone: "plain" };
  return { label: "Waiting for order 2", text: "Your discs are waiting for the second order. Your box ships when order 2 is in.", tone: "plain" };
}

/** The discs of a box that are still out. */
export const discsOut = (box: BoxView): BoxDisc[] => boxDiscs(box).filter((disc) => !disc.condition && !disc.checkedInAt);

/** The return is here, but not all of it. The days count on for the discs that are missing. */
function missingWords(box: BoxView): BoxWords {
  const { stage, dueDay } = box.returns;
  const discs = discsOut(box);
  // A free replacement is not in the list of ordered discs.
  const n = Math.max(1, discs.length);
  const names = discs.slice(0, 3).map((disc) => disc.name);
  const rest = discs.length - names.length;
  const which = names.length === 0 ? "the free replacement disc" : rest > 0 ? `${names.join(", ")} and ${rest} more` : names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : names[0]!;
  const label = `${plural(n, "disc")} still out`;
  const here = `Your return is here, but without ${which}.`;
  const ask = `Sent already, or no label? Email ${SUPPORT_EMAIL}.`;
  if (stage === "purchase") return { label, text: `${here} We may charge the replacement cost. We email you before any charge. ${ask}`, tone: "bad" };
  if (stage === "overdue") return { label, text: `${here} The return date was ${longDay(dueDay!)}. New boxes ship again when the rest is on its way back. ${ask}`, tone: "warn" };
  return { label, text: `${here} ${dueDay ? `Return by ${longDay(dueDay)}. ` : ""}${ask}`, tone: stage === "remind" ? "warn" : "plain" };
}

function closedWords(box: BoxView): BoxWords {
  const discs = boxDiscs(box);
  const bought = discs.filter((disc) => disc.condition === "purchased").length;
  const lost = discs.filter((disc) => disc.condition === "lost").length;
  if (lost > 0) {
    const what = [`${plural(lost, "disc")} did not come back.`, bought > 0 ? `${plural(bought, "disc")} counted as purchased.` : "", lost + bought < discs.length ? "The others are back." : ""];
    return { label: "Checked in", text: what.filter(Boolean).join(" "), tone: "plain" };
  }
  if (bought === 0) return { label: "Checked in", text: "All discs are back. Thank you.", tone: "good" };
  if (bought === discs.length) return { label: "Counted as purchased", text: "These discs were not returned.", tone: "bad" };
  return { label: "Checked in", text: `${plural(bought, "disc")} counted as purchased. The others are back.`, tone: "plain" };
}

export const boxDiscs = (box: BoxView): BoxDisc[] => box.orders.flatMap((order) => order.discs);

/** The words at the right of a disc, or null when nothing special happened to it. */
export function discNote(disc: BoxDisc, reported: boolean, boxIsBack: boolean): string | null {
  if (disc.condition === "purchased") return "Counted as purchased";
  if (reported || disc.condition === "damaged_reported") return "Damage reported";
  if (disc.condition === "lost") return "Not in the return";
  if (disc.condition === "damaged") return "Came back damaged";
  if (disc.checkedInAt && !boxIsBack) return "Checked in";
  return null;
}

type TrayDisc = Pick<BoxDisc, "name" | "format" | "posterKey" | "posterColor"> & { key: string };

/** The drawing of a box: placed orders, and for a box that is still open the discs queued for the next one. */
export function trayOrders(box: BoxView | null, size: number, queued: TrayDisc[][] = []): BoxOrderView[] {
  const placed = (box?.orders ?? []).map((order) => ({
    title: `Order ${order.slot}`,
    size: Math.max(box!.discsPerOrder, order.discs.length),
    discs: order.discs.map((disc) => ({ key: disc.lineId, name: disc.name, format: disc.format, posterKey: disc.posterKey, posterColor: disc.posterColor })),
    note: box!.status === "open" ? "Placed" : plural(order.discs.length, "disc"),
  }));
  if (box && box.status !== "open") return placed;
  const missing = (box?.ordersNeeded ?? 2) - placed.length;
  const next = Array.from({ length: Math.max(0, missing) }, (_, index) => {
    const discs = (queued[index] ?? []).slice(0, size);
    return { title: `Order ${placed.length + index + 1}`, size, discs, note: `${discs.length} of ${size} from your queue` };
  });
  return [...placed, ...next];
}

export type NextStep = {
  words: BoxWords;
  /** The box this is about, or null for a box that is not opened yet. */
  box: BoxView | null;
  action: { label: string; href: string } | null;
  /** Show how to send the box back. */
  returning: boolean;
};

const urgent = (box: BoxView) => ["purchase", "label_fee", "overdue", "remind"].indexOf(box.returns.stage);

/** The one thing to do now. `ready` is how many discs of the queue can go into the next order. */
export function nextStep(state: RentalState, ready: number): NextStep {
  const { subscription, live, next } = state;
  const about = (box: BoxView, action: NextStep["action"] = null): NextStep => ({ words: boxWords(box), box, action, returning: box.status === "delivered" });

  const late = live.filter((box) => urgent(box) >= 0).sort((a, b) => urgent(a) - urgent(b))[0];
  if (late) return about(late);

  if (next.ok) {
    const missing = next.discsPerOrder - ready;
    const place = missing <= 0;
    const action = place ? { label: `Place order ${next.slot}`, href: "/movie-que" } : { label: "Add discs to your queue", href: "/product-type/movies" };
    const open = live.find((box) => box.id === next.joinBoxId);
    if (open) {
      const step = about(open, action);
      return place || open.singleRequestedAt ? step : { ...step, words: { ...step.words, text: `${step.words.text} Add ${plural(missing, "more disc")} to place order ${next.slot}.` } };
    }
    const text = place ? `Your queue has the discs for order ${next.slot}. Check them and place it.` : `Add ${plural(missing, "more disc")} to place order 1.`;
    return { words: { label: `Order 1: ${Math.min(ready, next.discsPerOrder)} of ${next.discsPerOrder} discs`, text, tone: "plain" }, box: null, action, returning: false };
  }

  if (next.code === "plan_paused") {
    const words: BoxWords = { label: "Plan paused", text: "You keep your queue. Resume your plan to place an order.", tone: "warn" };
    return { words, box: live[0] ?? null, action: { label: "Resume plan", href: "/my-account/subscriptions" }, returning: live[0]?.status === "delivered" };
  }
  // Discs that are out come first: they have a date.
  const current = live.find((box) => box.status === "delivered") ?? live[0];
  if (current) return about(current, subscription ? null : { label: "See plans", href: "/subscribe" });
  if (next.code === "no_plan") {
    return { words: { label: "No plan yet", text: "Choose a plan to place an order. You can already fill your queue.", tone: "plain" }, box: null, action: { label: "See plans", href: "/subscribe" }, returning: false };
  }
  if (next.code === "month_used") {
    const opens = subscription?.periodEnd ? `New orders open on ${longDay(subscription.periodEnd)}.` : "New orders open when your plan renews.";
    return { words: { label: "All orders used this month", text: opens, tone: "plain" }, box: null, action: { label: "Fill your queue", href: "/product-type/movies" }, returning: false };
  }
  return { words: { label: "Next box opens later", text: "Your next box opens when your returned discs are checked in and your new month's orders are available.", tone: "plain" }, box: null, action: null, returning: false };
}

export type Step = { label: string; day: string | null; state: "done" | "now" | "half" | "todo" };

/** The five stations of a box. Only days that really happened get a date. */
export function boxSteps(box: BoxView): Step[] {
  const second = box.orders.length > 1 ? box.orders[box.orders.length - 1]!.placedAt : null;
  const stations: [string, Date | null, boolean][] = [
    ["Orders in", box.readyAt ?? second, box.status !== "open"],
    ["Shipped", box.shippedAt, Boolean(box.shippedAt)],
    ["With you", box.deliveredAt, Boolean(box.deliveredAt || box.returnScannedAt || box.closedAt)],
    ["Coming back", box.returnScannedAt, Boolean(box.returnScannedAt || (box.closedAt && box.shippedAt))],
    ["Checked in", box.closedAt, Boolean(box.closedAt)],
  ];
  const last = stations.findLastIndex(([, , done]) => done);
  if (last < 0) stations[0]![0] = `${box.orders.length} of ${box.ordersNeeded} orders in`;
  return stations.map(([label, at, done], index) => ({ label, day: at?.toISOString() ?? null, state: index < last ? "done" : index === last ? "now" : last < 0 && index === 0 ? "half" : "todo" }));
}
