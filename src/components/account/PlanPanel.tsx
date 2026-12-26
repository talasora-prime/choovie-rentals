import { ButtonLink, EmptyState, Notice } from "@/components/ui";
import { dollars } from "@/lib/plans";
import type { RentalState } from "@/lib/rentals/state";
import { ActionDialog } from "./ActionDialog";
import { waitsForOrder2 } from "./BoxActions";
import type { FormAction } from "./form-state";
import { longDay } from "./format";
import { WaitingOrder } from "./WaitingOrder";

export type PlanActions = { pause: FormAction; resume: FormAction; cancel: FormAction; keep: FormAction; shipSingle: FormAction };

/** The running plan. `monthOver`: the paid month ended during a pause, so going on costs a new month. */
export function PlanPanel({ state, monthOver, preview, today, actions }: { state: RentalState; monthOver: boolean; /** No card is charged on this site. */ preview: boolean; today: Date; actions: PlanActions }) {
  const live = state.subscription;
  if (!live) {
    return (
      <EmptyState title="No plan yet" action={<ButtonLink href="/subscribe" look="primary">See plans</ButtonLink>}>
        Choose a plan to place an order. You can already fill your queue.
      </EmptyState>
    );
  }
  const { plan } = live;
  const price = dollars(plan.priceCents);
  const end = live.periodEnd ? longDay(live.periodEnd) : null;
  const paused = live.status === "paused";
  const ending = live.cancelAtPeriodEnd;
  const box = state.live.find(waitsForOrder2);
  const waiting = (words: string) => box && <WaitingOrder box={{ id: box.id, number: box.number }} asked={Boolean(box.singleRequestedAt)} action={actions.shipSingle}><p>{words}</p></WaitingOrder>;
  const lastOrder = monthOver
    ? "Its box waits for order 2. Your plan ends today, so you can't place order 2 anymore."
    : state.ordersLeft === 0
      ? "Its box waits for order 2, and you have no orders left this month."
      : `Its box waits for order 2. ${paused ? "Resume your plan and place" : "Place"} order 2 before ${end}. After that you can't.`;
  const discsOut = state.live.some((box) => box.shippedAt && !box.closedAt);

  const payment = paused ? { name: "Next payment", value: "None while paused" } : ending ? { name: "Plan ends", value: end ?? "This month" } : monthOver ? { name: "Payment due", value: `${price} since ${end}` } : { name: "Next payment", value: `${price} on ${end ?? "your next month"}` };
  return (
    <>
      <section className="acc-plan" aria-labelledby="plan-name">
        <div>
          <h2 id="plan-name" className="ui-h2">{plan.name}</h2>
          <p className="acc-price"><strong>{price}</strong> a month</p>
        </div>
        <dl className="acc-facts">
          <div><dt>{payment.name}</dt><dd>{payment.value}</dd></div>
          <div><dt>Orders this month</dt><dd>{state.ordersUsed} used, {state.ordersLeft} left</dd></div>
          <div><dt>Each order</dt><dd>{plan.atATime} discs</dd></div>
          <div><dt>Shipping</dt><dd>Included both ways</dd></div>
        </dl>
      </section>

      {paused ? (
        <Notice
          tone="warn"
          title="Plan paused"
          action={
            <ActionDialog label="Resume plan" look="primary" title={`Resume ${plan.name}?`} action={actions.resume} values={{ cents: String(monthOver ? plan.priceCents : 0) }} confirm={monthOver ? `Resume and pay ${price}` : "Resume plan"}>
              {monthOver ? (
                <>
                  <p>You pay {price} today, {longDay(today)}. A new month starts today, with {plan.ordersPerMonth} new orders.</p>
                  {preview ? null : <p>We charge your default card.</p>}
                </>
              ) : (
                <p>This costs nothing now. {ending ? `Your plan still ends ${end}.` : `Your next payment is ${price} on ${end}.`}</p>
              )}
            </ActionDialog>
          }
        >
          You keep your queue. Resume your plan to place an order.
        </Notice>
      ) : null}
      {ending ? (
        <Notice
          tone="warn"
          title={`Plan ends ${end}`}
          action={
            <ActionDialog label="Keep my plan" look={paused ? "secondary" : "primary"} title={`Keep ${plan.name}?`} action={actions.keep} confirm="Keep my plan">
              <p>{paused ? "Your plan stays paused until you resume it." : `Your plan goes on as before. Your next payment is ${price} on ${end}.`}</p>
            </ActionDialog>
          }
        >
          {paused ? "Resume it to use it until then." : "You can use it until then."} Mail back any discs you still have by their return date.
        </Notice>
      ) : null}

      <section className="acc-section" aria-label="Change your plan">
        <ul className="acc-options">
          <li>
            <div><h3>Change to another plan</h3><p>You pay the full price of the new plan today, and a new month starts.</p></div>
            <ButtonLink href="/subscribe/change">Change plan</ButtonLink>
          </li>
          {!paused && !ending ? (
            <li>
              <div><h3>Take a break</h3><p>No payments and no new orders until you resume. You keep your queue.</p></div>
              <ActionDialog label="Pause plan" title={`Pause ${plan.name}?`} action={actions.pause} confirm="Pause plan" close="Don't pause" before={waiting("Its box waits for order 2. You can't place order 2 while your plan is paused, so order 1 waits here until you resume.")}>
                <p>Your plan pauses today. You won&apos;t be charged while it&apos;s paused, and you can&apos;t place orders.</p>
                {end ? <p>Resume before {end} and it costs nothing. Resume later and you pay {price} that day for a new month.</p> : null}
                <p>You keep your queue. {discsOut ? "The discs you have now still go back by their return date." : ""}</p>
              </ActionDialog>
            </li>
          ) : null}
          {!ending ? (
            <li>
              <div><h3>End your plan</h3><p>{monthOver ? "It ends today." : `It ends ${end}, with the month you paid for. You can change your mind until then.`}</p></div>
              <ActionDialog label="Cancel plan" look="danger" title={`Cancel ${plan.name}?`} action={actions.cancel} confirm="Cancel plan" confirmLook="danger" close="Keep my plan" before={waiting(lastOrder)}>
                {monthOver ? <p>Your plan ends today. You won&apos;t be charged again.</p> : <p>Your plan ends {end}. You can use it until then, and you won&apos;t be charged again. There is no refund for this month.</p>}
                <p>The same return dates apply after you cancel.</p>
              </ActionDialog>
            </li>
          ) : null}
        </ul>
      </section>
    </>
  );
}
