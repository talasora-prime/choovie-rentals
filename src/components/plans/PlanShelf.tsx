import { ButtonLink } from "@/components/ui/Button";
import { firstMonthCents, type Discount } from "@/lib/payments/discounts";
import { dollars, plans, type Plan } from "@/lib/plans";
import { boxesPerMonth } from "@/lib/rentals/rules";
import { PlanBoxes, type SpineDisc } from "./PlanBox";
import { changeHref, perMonth, planFacts, startHref } from "./words";

function Price({ plan, discount }: { plan: Plan; discount: Discount | null }) {
  if (!discount) return <p className="pl-price"><strong>{dollars(plan.priceCents)}</strong> a month</p>;
  return (
    <p className="pl-price">
      <strong>{dollars(firstMonthCents(plan, discount))}</strong> for the first month
      <span>Then {perMonth(plan.priceCents)}</span>
    </p>
  );
}

function Choose({ plan, current, discount }: { plan: Plan; current: Plan | null; discount: Discount | null }) {
  if (current?.slug === plan.slug) return <p className="pl-current">Your plan now</p>;
  if (current) return <ButtonLink href={changeHref(plan.slug)}>Change plan<span className="sr-only"> to {plan.name}</span></ButtonLink>;
  return <ButtonLink look="primary" href={startHref(plan.slug, discount?.code)}>Choose this plan<span className="sr-only">: {plan.name}</span></ButtonLink>;
}

/** The three plans as boxes on one shelf, all drawn to the same scale: more discs is a longer box. `onlyShow` is for the home page: under its own heading, without the buttons. */
export function PlanShelf({ discs, current = null, discount = null, onlyShow = false }: { discs: SpineDisc[]; current?: Plan | null; discount?: Discount | null; onlyShow?: boolean }) {
  const Heading = onlyShow ? "h3" : "h2";
  let used = 0;
  return (
    <ul id={onlyShow ? undefined : "plans"} className="pl-plans" aria-label="Plans">
      {plans.map((plan) => {
        const start = used;
        used += plan.discsPerMonth;
        const mine = discs.length ? Array.from({ length: plan.discsPerMonth }, (_, i) => discs[(start + i) % discs.length]!) : [];
        const facts = planFacts(plan);
        return (
          <li key={plan.slug} className="pl-plan" data-plan={plan.slug}>
            <PlanBoxes plan={plan} discs={mine} />
            <Heading>
              <span className="pl-count"><b>{plan.discsPerMonth}</b> discs a month</span>
              <span className="pl-name">{plan.name}{plan.popular ? <small>Popular</small> : null}</span>
            </Heading>
            <Price plan={plan} discount={discount} />
            <p className="pl-facts">
              <span>{facts.orders}</span>
              <span>{facts.boxes}</span>
              {boxesPerMonth(plan) > 1 ? <span>Place all {plan.ordersPerMonth} orders at once, or 2 at a time</span> : null}
            </p>
            {onlyShow ? null : <Choose plan={plan} current={current} discount={discount} />}
          </li>
        );
      })}
    </ul>
  );
}
