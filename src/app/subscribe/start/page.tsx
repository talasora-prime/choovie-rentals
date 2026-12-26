import Link from "next/link";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { AccountStep } from "@/components/plans/AccountStep";
import { PayForm } from "@/components/plans/PayForm";
import { CodeForm, quoteLines, Summary } from "@/components/plans/Summary";
import { changeHref, longDate, perMonth } from "@/components/plans/words";
import { ChangeNews } from "@/components/ui";
import { shelf } from "@/lib/catalog/queries";
import { gatewayName } from "@/lib/payments";
import { listCards } from "@/lib/payments/cards";
import { dollars, planBySlug } from "@/lib/plans";
import { pageMeta } from "@/lib/seo";
import { payAndStart, useAnotherAccount } from "../actions";
import { one, quotePlan, readVisitor, type Query } from "../read";
import "@/components/plans/plans.css";
import "@/components/plans/sign-up.css";

export const metadata = pageMeta({ title: "Start your plan", path: "/subscribe/start", personal: true });

/** Two steps on one address: an account, then the payment. The plan and the code stay in the address the whole way. */
export default async function StartPage({ searchParams }: { searchParams: Query }) {
  const query = await searchParams;
  const plan = planBySlug(one(query.plan));
  const code = one(query.code);
  if (!plan) redirect("/subscribe");
  const { member, live } = await readVisitor();
  if (live) redirect(live.plan.slug === plan.slug ? "/subscribe" : changeHref(plan.slug));

  const [quote, discs, cards] = await Promise.all([
    quotePlan(plan, code, member?.id ?? null, await headers()),
    shelf({ section: "movies", sort: "popular", limit: plan.discsPerMonth }),
    member ? listCards(member.id) : [],
  ]);
  const good = quote.discount?.code ?? null;
  const today = dollars(quote.todayCents);
  const gateway = gatewayName();
  return (
    <div className="ui-wrap pl-page su-page">
      <div className="su-head">
        <Link prefetch={false} href={good ? "/20off" : "/subscribe"}>Back to the plans</Link>
        <h1 className="ui-h1">Start {plan.name}</h1>
      </div>
      <Summary plan={plan} discs={discs} lines={quoteLines(quote)}>
        <CodeForm quote={quote} tried={code} />
        <ChangeNews
          watch={`${code} ${good}`}
          text={quote.codeError ? "" : quote.discount ? `${quote.discount.percentOff}% off with code ${good}. You pay ${today} today.` : `No discount code. You pay ${today} today.`}
          focus={['.su-code [aria-invalid="true"]', ".su-code-on a", ".su-code summary"]}
        />
      </Summary>
      <div className="su-steps">
        <ChangeNews watch={member ? "pay" : "account"} text={member ? "You are logged in. Next: payment." : ""} focus={[member ? "#step-pay" : "#step-account"]} />
        <section aria-labelledby="step-account">
          <h2 id="step-account" className="ui-h2">1. Your account</h2>
          {member ? (
            <form action={useAnotherAccount} className="su-done">
              <input type="hidden" name="plan" value={plan.slug} />
              <input type="hidden" name="code" value={code ?? ""} />
              <p>You are logged in as <strong>{member.email}</strong></p>
              <button type="submit">Use another account</button>
            </form>
          ) : (
            <AccountStep plan={plan.slug} code={code} mode={one(query.login) ? "login" : "register"} />
          )}
        </section>
        <section aria-labelledby="step-pay">
          <h2 id="step-pay" className="ui-h2">2. Payment</h2>
          {member ? (
            <PayForm
              key={`${plan.slug}:${good}`}
              gateway={gateway}
              card={cards[0] ?? null}
              amountCents={quote.todayCents}
              pay={payAndStart.bind(null, plan.slug, good, quote.todayCents)}
              label={`Pay ${today} and start`}
              busyLabel="Starting your plan"
              doneHref="/subscribe/welcome"
            >
              <p>
                You pay {today} today, then {perMonth(quote.monthlyCents)} from {longDate(quote.nextPayment)} until you cancel. You can cancel in My Account.{" "}
                <Link prefetch={false} href="/terms-and-conditions">Terms and conditions</Link>
              </p>
              <p className="su-preview">Preview: no real orders or payments</p>
            </PayForm>
          ) : (
            <p className="su-later">{today} today. You enter your card here once you have an account.</p>
          )}
        </section>
      </div>
    </div>
  );
}
