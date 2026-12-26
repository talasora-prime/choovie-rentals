import { ButtonLink, Notice } from "@/components/ui";
import type { LiveSubscription } from "@/lib/rentals/state";
import type { Plan } from "@/lib/plans";
import { longDate, perMonth } from "./words";

const manage = <ButtonLink href="/my-account/subscriptions" size="sm">Manage your plan</ButtonLink>;

/** What a member sees above the plans: which one they have, and what happens next. */
export function MemberNotice({ live, ended }: { live: LiveSubscription | null; ended: { plan: Plan; at: Date | null } | null }) {
  if (live?.status === "paused") {
    return (
      <Notice tone="warn" title="Plan paused" action={<ButtonLink href="/my-account/subscriptions" size="sm">Resume your plan</ButtonLink>}>
        You are on {live.plan.name}. You keep your queue. Resume your plan to place an order.
      </Notice>
    );
  }
  if (live?.cancelAtPeriodEnd) {
    return (
      <Notice tone="warn" title={live.periodEnd ? `Plan ends ${longDate(live.periodEnd)}` : "Your plan ends with this month"} action={manage}>
        You are on {live.plan.name}. You can use it until then. Mail back any discs you still have by their return date.
      </Notice>
    );
  }
  if (live) {
    return (
      <Notice title={`You are on ${live.plan.name}`} action={manage}>
        {perMonth(live.plan.priceCents)}.{live.periodEnd ? ` Next payment ${longDate(live.periodEnd)}.` : ""}
      </Notice>
    );
  }
  if (!ended) return null;
  return (
    <Notice title={ended.at ? `Your plan ended ${longDate(ended.at)}` : "Your plan has ended"}>
      Your last plan was {ended.plan.name}. Your queue is still here. Choose a plan to place an order again.
    </Notice>
  );
}
