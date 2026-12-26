import Link from "next/link";
import type { ReactNode } from "react";
import { BoxTray, ButtonLink, Notice } from "@/components/ui";
import { dollars, plans } from "@/lib/plans";
import type { RentalState } from "@/lib/rentals/state";
import type { DiscView } from "@/lib/queue/discs";
import { BoxActions, type BoxActionSet } from "./BoxActions";
import { BoxRoute, ReturnSteps } from "./BoxParts";
import { BoxRows } from "./Boxes";
import { nextStep, trayOrders } from "./box-words";
import { longDay, plural } from "./format";

type Props = {
  state: RentalState;
  /** Discs of the queue that can go into the next orders, order by order. */
  queued: DiscView[][];
  queueCount: number;
  reported: ReadonlySet<string>;
  actions: BoxActionSet;
  /** Something to settle first, such as a payment that failed. */
  before?: ReactNode;
};

/** One look: which box is where, what to do next, and by when. */
export function Overview({ state, queued, queueCount, reported, actions, before }: Props) {
  const { subscription } = state;
  const step = nextStep(state, queued[0]?.length ?? 0);
  const { box } = step;
  // Orders are closed until the payment is settled, so no words that ask for one.
  const words = before && !box ? { ...step.words, text: "Your discs stay in your queue. You can place this order once your payment goes through." } : step.words;
  const size = state.next.ok ? state.next.discsPerOrder : (box?.discsPerOrder ?? subscription?.plan.atATime ?? 6);
  const tray = trayOrders(box, size, queued.map((order) => order.map((disc) => ({ ...disc, key: disc.discId }))));
  const others = state.live.filter((other) => other.id !== box?.id);
  const ending = subscription?.cancelAtPeriodEnd && subscription.periodEnd ? longDay(subscription.periodEnd) : null;

  return (
    <>
      {before}
      {ending ? (
        <Notice tone="warn" title={`Plan ends ${ending}`} action={<ButtonLink href="/my-account/subscriptions" size="sm">See your plan</ButtonLink>}>
          {subscription!.status === "paused" ? "Resume it to use it until then." : "You can use it until then."} Mail back any discs you still have by their return date.
        </Notice>
      ) : null}
      <div className="acc-now">
        <div className="acc-now-words">
          <h1 className="acc-state" data-tone={words.tone}>{words.label}</h1>
          <p className="acc-lede">{words.text}</p>
          <div className="acc-buttons">
            {step.action && !before ? <ButtonLink href={step.action.href} look="primary">{step.action.label}</ButtonLink> : null}
            {box ? <BoxActions box={box} reported={reported} actions={actions} report={false} /> : null}
          </div>
          {step.returning && box ? <ReturnSteps box={box} /> : null}
        </div>
        <div className="acc-now-box">
          <BoxTray orders={tray} label={box ? `Box ${box.number}` : "Your next box"} />
          {box ? <p className="acc-muted">Box {box.number}. <Link prefetch={false} href={`/my-account/orders#box-${box.number}`} className="acc-link">See its discs and dates</Link></p> : null}
        </div>
      </div>
      {box ? <BoxRoute box={box} /> : null}
      {others.length > 0 ? (
        <section className="acc-section">
          <h2 className="ui-h3">Your other {others.length === 1 ? "box" : "boxes"}</h2>
          <BoxRows boxes={others} />
        </section>
      ) : null}
      <PlanFacts state={state} queueCount={queueCount} />
    </>
  );
}

function PlanFacts({ state, queueCount }: { state: RentalState; queueCount: number }) {
  const { subscription } = state;
  const facts: { name: string; value: string; note: string; href: string; link: string }[] = subscription
    ? [
        { name: "Plan", value: subscription.plan.name, note: subscription.status === "paused" ? "Paused" : `${dollars(subscription.plan.priceCents)} a month`, href: "/my-account/subscriptions", link: "See your plan" },
        { name: "Orders this month", value: `${state.ordersLeft} of ${subscription.plan.ordersPerMonth} left`, note: `${subscription.plan.atATime} discs each`, href: "/my-account/orders", link: "See your orders" },
      ]
    : [{ name: "Plan", value: "No plan yet", note: `From ${dollars(Math.min(...plans.map((plan) => plan.priceCents)))} a month`, href: "/subscribe", link: "See plans" }];
  facts.push({ name: "Movie Queue", value: plural(queueCount, "disc"), note: queueCount === 0 ? "Add the discs you want to see" : "In the order you want them", href: "/movie-que", link: "Open your queue" });
  return (
    <section className="acc-section" aria-label="Your plan and queue">
      <dl className="acc-facts acc-facts-big">
        {facts.map((fact) => (
          <div key={fact.name}>
            <dt>{fact.name}</dt>
            <dd><strong>{fact.value}</strong><span>{fact.note}</span><Link prefetch={false} href={fact.href} className="acc-link">{fact.link}</Link></dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
