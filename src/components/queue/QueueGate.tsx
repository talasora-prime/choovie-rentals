import Link from "next/link";
import { Lock } from "lucide-react";
import { LOGIN_REDIRECT, SUBSCRIBE_REDIRECT } from "@/lib/queue/access";
import { QueueGuide } from "./QueueGuide";
import { QueuePage } from "./QueuePage";

function LockMark() {
  return (
    <span className="grid h-12 w-12 place-items-center rounded-md border border-gold/50 text-gold">
      <Lock size={22} aria-hidden="true" />
    </span>
  );
}

/** Logged-out and no-plan visitors stay on Movie Queue. The buttons leave for sign-in or plans. */
export function QueueGate({ kind }: { kind: "login" | "subscribe" }) {
  if (kind === "login") {
    return (
      <QueuePage>
        <section className="grid gap-6 rounded-md border border-line bg-navy p-6 lg:grid-cols-[minmax(0,1fr)_280px]">
          <div className="grid content-start gap-4">
            <LockMark />
            <h2 className="text-2xl">Log in to access your Movie Queue</h2>
            <p className="max-w-xl text-muted">Log in to view your queue. An active subscription lets you add titles and put them in your preferred order.</p>
            <div className="flex flex-wrap gap-3">
              <Link href={LOGIN_REDIRECT} className="btn w-full sm:w-fit">
                Log in
              </Link>
              <Link href={SUBSCRIBE_REDIRECT} className="btn-outline w-full sm:w-fit">
                View plans
              </Link>
            </div>
          </div>
          <QueueGuide />
        </section>
      </QueuePage>
    );
  }

  return (
    <QueuePage>
      <section role="status" aria-label="Queue unavailable" className="grid justify-items-center gap-4 rounded-md border border-line bg-navy px-6 py-12 text-center">
        <LockMark />
        <h2 className="text-2xl">No active plan</h2>
        <p className="max-w-xl text-muted">
          Subscribe to a disc plan to add movies and shows, save your preferred order, and use your plan&apos;s disc allowance.
        </p>
        <Link href={SUBSCRIBE_REDIRECT} className="btn w-full sm:w-auto">
          View subscription plans
        </Link>
      </section>
    </QueuePage>
  );
}
