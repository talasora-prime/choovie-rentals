import Link from "next/link";
import type { ReactNode } from "react";
import { PRIORITY_SHIPPING_CENTS } from "@/lib/checkout/types";
import { faqById } from "@/lib/faq";
import { dollars, planBySlug, plans } from "@/lib/plans";
import { LABEL_FEE_CENTS, LABEL_FEE_DAY, PURCHASE_DAY, REMINDER_DAY, RETURN_DAY } from "@/lib/rentals/rules";

const sizes = [...new Set(plans.map((plan) => plan.atATime))].join(" or ");

const masterpiece = planBySlug("masterpiece")!;
const infinite = planBySlug("infinite")!;

/** One month, start to end. */
export function MonthSteps() {
  return (
    <section className="pl-section" aria-labelledby="month">
      <h2 id="month" className="ui-h2">How a month works</h2>
      <ol className="pl-steps">
        <li><h3>Place two orders</h3><p>Pick {sizes} discs for each, straight from your Movie Queue.</p></li>
        <li><h3>We ship the box</h3><p>It leaves when both orders are in. USPS takes <span className="whitespace-nowrap">2-5</span> business days.</p></li>
        <li><h3>Watch, then mail it back</h3><p>Same box, return label inside, any blue USPS mailbox.</p></li>
        <li><h3>Your next box opens</h3><p>When your returned discs are checked in and your new month&apos;s orders are available.</p></li>
      </ol>
    </section>
  );
}

/** The return rules in one breath (docs/COPY.md), printed like the label in the box. */
export function ReturnLabel() {
  const days: [number, string][] = [
    [REMINDER_DAY, "We email you a reminder."],
    [RETURN_DAY, "Your return date. After it, new boxes wait until USPS scans your return."],
    [LABEL_FEE_DAY, `No scan yet: we send a new label and charge ${dollars(LABEL_FEE_CENTS)}.`],
    [PURCHASE_DAY, "Not back: the discs count as purchased, at replacement cost."],
  ];
  return (
    <section className="pl-label" aria-labelledby="returns">
      <div>
        <h2 id="returns" className="ui-h2">Mail your discs back within {RETURN_DAY} days of delivery</h2>
        <p>We always email before any charge.</p>
      </div>
      <dl>
        {days.map(([day, text]) => (
          <div key={day}><dt>Day {day}</dt><dd>{text}</dd></div>
        ))}
      </dl>
      <p className="pl-label-note">
        This applies to orders shipped on or after January 1, 2027. Earlier orders follow the policy in effect when they shipped.{" "}
        <Link prefetch={false} href="/terms-and-conditions#return-window">Read the full rule</Link>
      </p>
    </section>
  );
}

function Answer({ question, id, children }: { question: string; id?: string; children: ReactNode }) {
  return (
    <div>
      <h3 className="ui-h3">{question}</h3>
      <p>{children}</p>
      {id ? <Link prefetch={false} href={`/faq#${faqById(id).id}`}>Full answer<span className="sr-only">: {question}</span></Link> : null}
    </div>
  );
}

/** The questions people have at this point, answered on the spot. */
export function PlanAnswers() {
  return (
    <section className="pl-section" aria-labelledby="answers">
      <h2 id="answers" className="ui-h2">Before you choose</h2>
      <div className="pl-answers">
        <Answer question="Which plan fits me?">{masterpiece.name}, if you watch a movie or two a night. {infinite.name}, if you watch whole TV series.</Answer>
        <Answer question="How do TV shows count?">Each disc counts as one. A season is usually 3-6 discs. Add the whole season at once, or only the discs you want.</Answer>
        <Answer question="When do I pay?">When you sign up, then once a month from that date.</Answer>
        <Answer id="how-do-i-cancel-or-change-my-plan" question="Can I cancel?">Yes, in My Account. Your plan runs until the end of the month you paid for. We don&apos;t refund the rest of it.</Answer>
        <Answer id="how-do-i-cancel-or-change-my-plan" question="Can I change or pause my plan?">Yes. When you change, you pay the full price of the new plan and a new month starts. When you pause, you keep your queue.</Answer>
        <Answer id="when-will-my-order-ship" question="When does my box ship?">Monday to Friday, usually within 1-2 business days after your second order is in.</Answer>
        <Answer id="is-shipping-free" question="What does shipping cost?">It is included both ways. Priority Mail to you is {dollars(PRIORITY_SHIPPING_CENTS)} extra, if you want it faster.</Answer>
        <Answer id="how-does-choovie-ship-my-orders" question="Do I have to order everything at once?">No. Place order 1 now and order 2 later. The box waits for both.</Answer>
        <Answer id="what-if-a-disc-is-damaged" question="What if a disc doesn't play?">Tell us. A replacement comes in your next box, free.</Answer>
      </div>
    </section>
  );
}
