import Link from "next/link";
import { redirect } from "next/navigation";
import { PayForm } from "@/components/plans/PayForm";
import { Summary } from "@/components/plans/Summary";
import { longDate, perMonth, planFacts, startHref } from "@/components/plans/words";
import { nextMonth } from "@/lib/account/period";
import { shelf } from "@/lib/catalog/queries";
import { now } from "@/lib/clock";
import { gatewayName } from "@/lib/payments";
import { listCards } from "@/lib/payments/cards";
import { dollars, planBySlug, type Plan } from "@/lib/plans";
import { readRentalState } from "@/lib/rentals/state";
import { pageMeta } from "@/lib/seo";
import { payAndChange } from "../actions";
import { one, readVisitor, type Query } from "../read";
import "@/components/plans/plans.css";
import "@/components/plans/sign-up.css";

export const metadata = pageMeta({ title: "Change your plan", path: "/subscribe/change", personal: true });

const rows: [label: string, value: (plan: Plan) => string][] = [
  ["Price", (plan) => perMonth(plan.priceCents)],
  ["Discs", (plan) => `${plan.discsPerMonth} a month`],
  ["Orders", (plan) => planFacts(plan).orders],
  ["Boxes", (plan) => planFacts(plan).boxes],
];

/** What changes, when, and what it costs today. Then one button. */
export default async function ChangePage({ searchParams }: { searchParams: Query }) {
  const plan = planBySlug(one((await searchParams).plan));
  if (!plan) redirect("/subscribe");
  const { member, live } = await readVisitor();
  if (!member) redirect(`/my-account?next=${encodeURIComponent(`/subscribe/change?plan=${plan.slug}`)}`);
  if (!live) redirect(startHref(plan.slug));
  if (live.plan.slug === plan.slug) redirect("/subscribe");

  const [state, cards, discs] = await Promise.all([readRentalState(member.id), listCards(member.id), shelf({ section: "movies", sort: "popular", limit: plan.discsPerMonth })]);
  const from = longDate(nextMonth(now()));
  const price = dollars(plan.priceCents);
  const open = state.live.find((box) => box.status === "open" && box.orders.length < box.ordersNeeded);
  return (
    <div className="ui-wrap pl-page su-page">
      <div className="su-head">
        <Link prefetch={false} href="/subscribe">Back to the plans</Link>
        <h1 className="ui-h1">Change to {plan.name}</h1>
      </div>
      <Summary plan={plan} discs={discs} lines={[{ label: "Today", value: price, strong: true }, { label: `Then each month, from ${from}`, value: price }]} />
      <div className="su-steps">
        <section aria-labelledby="what-changes">
          <h2 id="what-changes" className="ui-h2">What changes</h2>
          <table className="su-compare">
            <thead><tr><td /><th scope="col">Now: {live.plan.name}</th><th scope="col">New: {plan.name}</th></tr></thead>
            <tbody>
              {rows.map(([label, value]) => (
                <tr key={label}><th scope="row">{label}</th><td>{value(live.plan)}</td><td>{value(plan)}</td></tr>
              ))}
            </tbody>
          </table>
        </section>
        <section aria-labelledby="when">
          <h2 id="when" className="ui-h2">It changes today</h2>
          <ul className="su-facts">
            <li>You pay the full price of the new plan and a new month starts. We don&apos;t refund the rest of your current month.</li>
            {state.ordersLeft > 0 && live.status === "active" ? (
              <li><strong>You have {state.ordersLeft} {state.ordersLeft === 1 ? "order" : "orders"} left this month.</strong> Place {state.ordersLeft === 1 ? "it" : "them"} first, or you lose {state.ordersLeft === 1 ? "it" : "them"} when you change.</li>
            ) : null}
            {open ? <li>The box you started stays as it is. Its next order still has {open.discsPerOrder} discs.</li> : null}
            {live.status === "paused" ? <li>Your plan is paused. Changing it ends the pause.</li> : null}
            {live.cancelAtPeriodEnd ? <li>Your plan was going to end{live.periodEnd ? ` ${longDate(live.periodEnd)}` : ""}. After this change it goes on each month until you cancel.</li> : null}
          </ul>
          <PayForm gateway={gatewayName()} card={cards[0] ?? null} amountCents={plan.priceCents} pay={payAndChange.bind(null, plan.slug)} label={`Pay ${price} and change plan`} busyLabel="Changing your plan" doneHref="/my-account/subscriptions">
            <p className="su-code-on"><Link prefetch={false} href="/my-account/subscriptions">Keep {live.plan.name}</Link></p>
            <p className="su-preview">Preview: no real orders or payments</p>
          </PayForm>
        </section>
      </div>
    </div>
  );
}
