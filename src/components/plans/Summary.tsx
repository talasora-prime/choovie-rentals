import Form from "next/form";
import Link from "next/link";
import type { ReactNode } from "react";
import type { Quote } from "@/app/subscribe/read";
import { Button, TextField } from "@/components/ui";
import { dollars } from "@/lib/plans";
import { PlanBoxes, type SpineDisc } from "./PlanBox";
import { longDate, perMonth, planFacts, startHref } from "./words";

type Line = { label: ReactNode; value: string; strong?: boolean };

/** What you pay today and each month after, next to what you get for it. */
export function Summary({ plan, discs, lines, children }: { plan: Quote["plan"]; discs: SpineDisc[]; lines: Line[]; children?: ReactNode }) {
  const facts = planFacts(plan);
  return (
    <aside className="su-summary" aria-label="Your plan and price">
      <div className="su-plan">
        <div>
          <h2 className="ui-h3">{plan.name}</h2>
          <p>{plan.discsPerMonth} discs a month: {facts.orders}, in {facts.boxes}. Shipping included both ways.</p>
        </div>
        <PlanBoxes plan={plan} discs={discs} />
      </div>
      <dl className="su-lines">
        {lines.map((line, index) => (
          <div key={index} className={line.strong ? "su-strong" : undefined}><dt>{line.label}</dt><dd>{line.value}</dd></div>
        ))}
      </dl>
      {children}
    </aside>
  );
}

export function quoteLines({ discount, todayCents, monthlyCents, nextPayment }: Quote): Line[] {
  return [
    ...(discount
      ? [
          { label: "First month", value: dollars(monthlyCents) },
          { label: `Code ${discount.code}, ${discount.percentOff}% off`, value: `-${dollars(monthlyCents - todayCents)}` },
        ]
      : []),
    { label: "Today", value: dollars(todayCents), strong: true },
    { label: `Then each month, from ${longDate(nextPayment)}`, value: dollars(monthlyCents) },
  ];
}

/** The code goes into the address, so login, reload and the back button keep it. The server checks it on every step. */
export function CodeForm({ quote, tried }: { quote: Quote; tried: string | null }) {
  if (quote.discount) {
    return (
      <p className="su-code-on">
        Then {perMonth(quote.monthlyCents)}. <Link href={startHref(quote.plan.slug)} replace scroll={false}>Remove code</Link>
      </p>
    );
  }
  return (
    <details className="su-code" open={Boolean(quote.codeError)}>
      <summary>Have a discount code?</summary>
      <Form action="/subscribe/start" replace scroll={false}>
        <input type="hidden" name="plan" value={quote.plan.slug} />
        <TextField key={tried} label="Discount code" name="code" defaultValue={tried ?? ""} error={quote.codeError} autoCapitalize="characters" autoComplete="off" spellCheck={false} maxLength={40} required />
        <Button type="submit">Apply code</Button>
      </Form>
    </details>
  );
}
