// May the member place an order now, and if not, what happens next? One answer for the queue, the cart and the checkout.
// The words come from docs/COPY.md.
import type { UnpaidMonth } from "@/lib/account/renewal";
import { longDay } from "@/components/account/format";
import { now } from "@/lib/clock";
import { dollars } from "@/lib/plans";
import type { RentalState } from "@/lib/rentals/state";

export type OrderNotice = { tone: "info" | "warn" | "bad"; title: string; text: string; action?: { label: string; href: string } };
export type OrderStatus = { canOrder: boolean; notice: OrderNotice | null };

const PLAN = "/my-account/subscriptions";
const NO_PLAN: OrderNotice = { tone: "info", title: "No plan yet", text: "Choose a plan to place an order. You can already fill your queue.", action: { label: "See plans", href: "/subscribe" } };

const wait = (notice: OrderNotice): OrderStatus => ({ canOrder: false, notice });

export function orderStatus(state: RentalState, unpaid: UnpaidMonth | null, at: Date = now()): OrderStatus {
  const { subscription, next, live } = state;
  if (subscription?.cancelAtPeriodEnd && subscription.periodEnd && subscription.periodEnd <= at) return wait(NO_PLAN);
  if (unpaid) {
    return wait({
      tone: "bad",
      title: "Your last monthly payment didn't go through",
      text: `${dollars(unpaid.amountCents)} for ${unpaid.planName}. You can place orders again once it's paid.`,
      action: { label: "Pay in My Account", href: PLAN },
    });
  }
  if (next.ok) {
    const box = live.find((one) => one.id === next.joinBoxId);
    if (box?.singleRequestedAt) return { canOrder: true, notice: { tone: "info", title: "You asked us to ship order 1", text: "We'll email you once we've looked at it." } };
    const late = live.find((one) => one.returns.pausesShipping);
    if (late) {
      const text = `Your return date was ${longDay(late.returns.dueDay!)}. New boxes ship again when USPS scans your return.`;
      return { canOrder: true, notice: { tone: "warn", title: "Shipping paused", text, action: { label: "See your boxes", href: "/my-account/orders" } } };
    }
    if (box && next.slot === 2) return { canOrder: true, notice: { tone: "info", title: "Waiting for order 2", text: "Your discs are waiting for the second order. Your box ships when order 2 is in." } };
    return { canOrder: true, notice: null };
  }
  if (next.code === "no_plan") return wait(NO_PLAN);
  if (next.code === "plan_paused") {
    return wait({ tone: "warn", title: "Plan paused", text: "You keep your queue. Resume your plan to place an order.", action: { label: "Resume plan", href: PLAN } });
  }
  if (next.code === "month_used") {
    const day = subscription?.periodEnd;
    if (subscription?.cancelAtPeriodEnd && day) {
      return wait({ tone: "info", title: `Plan ends ${longDay(day)}`, text: "You've used all orders of this month. Mail back any discs you still have by their return date." });
    }
    return wait({ tone: "info", title: "All orders used this month", text: day ? `New orders open on ${longDay(day)}.` : "New orders open when your plan renews." });
  }
  return wait({ tone: "info", title: "Next box opens later", text: "Your next box opens when your returned discs are checked in and your new month's orders are available." });
}
