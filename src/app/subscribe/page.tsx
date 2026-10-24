import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Check } from "lucide-react";
import { dollars, plans } from "@/lib/plans";
import styles from "./subscribe.module.css";

export const metadata: Metadata = { title: "Subscribe" };

const benefitLines = (plan: (typeof plans)[number]) => [
  `${plan.discsPerMonth} discs per month`,
  `${plan.atATime} discs must be ordered at one time`,
  `${plan.ordersPerMonth} order(s) per month`,
];

export function SubscribePlans({ price = "monthly" }: { price?: "monthly" | "first-month" }) {
  return (
    <div className={styles.page}>
      <section className={styles.promo} aria-labelledby="subscribe-offer">
        <div className={styles.glow} aria-hidden="true" />
        <div className={`shell ${styles.promoInner}`}>
          <div className={styles.copy}>
            <h1 id="subscribe-offer" className={styles.headline}>
              Enjoy <span className={styles.offer}>20% Off</span>
              <br />
              Your First Month
            </h1>
            <a href="#subscription-pricing" className={`btn ${styles.jump}`}>
              Explore Subscription Options
              <ArrowRight size={16} aria-hidden="true" />
            </a>
          </div>
          <p className={styles.mark} aria-hidden="true">
            <span className={styles.percent}>20%</span>
            <span className={styles.off}>OFF</span>
          </p>
        </div>
      </section>

      <section id="subscription-pricing" className={`shell ${styles.pricing}`} aria-labelledby="pricing-title">
        <div className={styles.intro}>
          <h2 id="pricing-title" className={styles.title}>
            Subscription pricing
          </h2>
          <p className={styles.lede}>All prices are based on monthly level per one plan.</p>
        </div>

        <div className={styles.badgeRow} aria-hidden="true">
          {plans.map((plan) => (
            <div key={plan.slug} className={styles.badgeSlot}>
              {plan.popular ? <span className={styles.badge}>POPULAR</span> : null}
            </div>
          ))}
        </div>

        <div className={styles.plans}>
          {plans.map((plan) => (
            <article key={plan.slug} className={`${styles.card} ${plan.popular ? styles.popular : ""}`}>
              {plan.popular ? <span className={styles.badge}>POPULAR</span> : null}
              <div>
                <h3 className={styles.planName}>{plan.name}</h3>
                <p className={styles.price}>
                  <span className={styles.amount}>{dollars(price === "first-month" ? plan.firstMonthCents : plan.priceCents)}</span>
                  <span className={styles.period}>{price === "first-month" ? " first month" : "/ month"}</span>
                </p>
                {price === "monthly" ? <p className={styles.first}>First month {dollars(plan.firstMonthCents)}</p> : <p className={styles.first}>Then {dollars(plan.priceCents)} / month</p>}
              </div>
              <div className={styles.rule} />
              <div>
                <p className={styles.includes}>INCLUDES</p>
                <ul className={styles.benefits}>
                  {benefitLines(plan).map((line) => (
                    <li key={line} className={styles.benefit}>
                      <Check size={16} className={styles.check} aria-hidden="true" />
                      {line}
                    </li>
                  ))}
                </ul>
              </div>
              <form action="/api/subscribe" method="post">
                <input type="hidden" name="plan" value={plan.slug} />
                {price === "first-month" ? <input type="hidden" name="discount" value="20off" /> : null}
                <button type="submit" className={`btn ${styles.cta}`}>Get This Plan <ArrowRight size={16} aria-hidden="true" /></button>
              </form>
            </article>
          ))}
        </div>
      </section>

      <section className={`shell ${styles.tier}`} aria-labelledby="tier-title">
        <div className={styles.tierRule} />
        <div className={styles.tierGrid}>
          <div>
            <div className={styles.accent} aria-hidden="true" />
            <h2 id="tier-title" className={styles.tierTitle}>
              Subscription tier info
            </h2>
            <p className={styles.lede}>
              Free Shipping both ways on all subscription plans! All plans are billed monthly based on your sign up date.
            </p>
          </div>
          <div className={styles.tierCopy}>
            <p>
              Once you&apos;ve placed your first order, go ahead and place your next one right away, you don&apos;t need to wait for us to receive your returns first. Based on your subscription tier, we&apos;ll ship your full month&apos;s order together after we&apos;ve received all the orders that make up that batch (for example, both orders on a 12- or 16-disc plan, or 2 of your 4 orders on a 32-disc plan).
            </p>
            <p>
              Just choose your plan, register, check your email/spam for new signup information, log in with your username and password and begin adding discs to your queue!
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}

export default function Subscribe() {
  return <SubscribePlans />;
}
