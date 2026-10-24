import type { Metadata } from "next";
import Link from "next/link";
import { LockKeyhole } from "lucide-react";
import { getSessionMember } from "@/lib/account/member";
import { readMemberPlanStatus } from "@/lib/account/plan-status";
import styles from "@/components/commerce/commerce.module.css";

export const metadata: Metadata = { title: "Movie Queue" };

const steps = [
  ["01", "Find a title", "Browse movies and shows you’d like to watch."],
  ["02", "Choose your order", "Move favorites to the top of your queue."],
  ["03", "Keep it yours", "Add, remove or reorder titles whenever you visit."],
] as const;

export default async function Page() {
  const member = await getSessionMember();
  const plan = member ? await readMemberPlanStatus(member.id) : null;
  const subscription = plan?.subscription ?? null;
  const active = subscription?.status === "active" ? subscription : null;

  return (
    <section className={`shell ${styles.page}`}>
      <header className={styles.intro}>
        <h1>Movie Queue</h1>
        <p>Choose what to watch next, then set your priority order.</p>
      </header>
      {member ? (
        <MemberQueue
          planName={active?.plan.name ?? null}
          pausedName={subscription?.status === "paused" ? subscription.plan.name : null}
          limits={active?.plan ?? null}
        />
      ) : (
        <GuestQueue />
      )}
    </section>
  );
}

function GuestQueue() {
  return (
    <div className={styles.access}>
      <div className={styles.lead}>
        <span className={styles.icon} aria-hidden="true">
          <LockKeyhole size={24} />
        </span>
        <h2>Log in to access your Movie Queue</h2>
        <p>Log in to view your queue. An active subscription lets you add titles and put them in your preferred order.</p>
        <div className={styles.actions}>
          <Link href="/my-account" className="btn min-h-11">
            Log in
          </Link>
          <Link href="/subscribe" className={`${styles.textLink} choovie-link`}>
            View plans
          </Link>
        </div>
      </div>
      <div className={styles.rule} aria-hidden="true" />
      <QueueGuide />
    </div>
  );
}

function MemberQueue({
  planName,
  pausedName,
  limits,
}: {
  planName: string | null;
  pausedName: string | null;
  limits: { discsPerMonth: number; atATime: number; ordersPerMonth: number } | null;
}) {
  return (
    <div className={styles.layout}>
      <section className={styles.emptyQueue} aria-labelledby="queue-status-heading" role="status">
        <h2 id="queue-status-heading">Queue unavailable</h2>
        <p>
          Saved titles cannot currently load here, so this page does not show whether any are waiting. Nothing on this
          screen can add, remove, or reorder a queue.
        </p>
        <div className={styles.actions}>
          <Link href="/product-type/movies" className="btn min-h-11">
            Browse movies
          </Link>
          <Link href="/product-type/tv-shows" className={`${styles.textLink} choovie-link`}>
            Browse shows
          </Link>
        </div>
      </section>
      <aside className={styles.aside}>
        <section className={styles.plan} aria-labelledby="queue-plan-heading">
          <p className={styles.kicker}>Your subscription</p>
          <h2 id="queue-plan-heading">{planName ?? "No active plan"}</h2>
          {limits ? (
            <ul className={styles.limits}>
              <li>
                {limits.discsPerMonth} discs / month · {limits.atATime} discs at a time
              </li>
              <li>{limits.ordersPerMonth} orders / month</li>
            </ul>
          ) : (
            <p>
              {pausedName
                ? `${pausedName} is paused. Titles stay off this queue until the plan is active again.`
                : "Subscribe to a disc plan before titles can be queued."}
            </p>
          )}
          <Link href={planName ? "/my-account/subscriptions" : "/subscribe"} className={`${styles.textLink} choovie-link`}>
            {planName ? "Review plan limits" : "View subscription plans"}
          </Link>
        </section>
      </aside>
    </div>
  );
}

function QueueGuide() {
  return (
    <section aria-labelledby="queue-guide-heading">
      <h2 id="queue-guide-heading" className={styles.guideTitle}>
        How your queue works
      </h2>
      <ol className={styles.guide}>
        {steps.map(([number, title, body]) => (
          <li key={number} className={styles.step}>
            <span>{number}</span>
            <div>
              <h3>{title}</h3>
              <p>{body}</p>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
