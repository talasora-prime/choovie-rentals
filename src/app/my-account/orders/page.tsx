import type { Metadata } from "next";
import { Suspense } from "react";
import { BoxSection, PastBoxes } from "@/components/account/Boxes";
import { nextStep } from "@/components/account/box-words";
import { AccountSkeleton } from "@/components/account/Skeleton";
import { accountMember } from "@/components/account/session";
import { ButtonLink, EmptyState } from "@/components/ui";
import { listDiscIssues } from "@/lib/account/box-requests";
import { pastBoxes, readRentalState } from "@/lib/rentals/state";
import { pageMeta } from "@/lib/seo";
import { reportDamageAction, shipSingleAction } from "../actions";

export const metadata: Metadata = pageMeta({ title: "Orders and returns", path: "/my-account/orders", personal: true });

const STEP = 12;
const MOST = 600;

export default async function Page({ searchParams }: { searchParams: Promise<{ past?: string | string[] }> }) {
  const member = await accountMember("/my-account/orders");
  const asked = Number((await searchParams).past);
  const past = Number.isInteger(asked) ? Math.min(MOST, Math.max(STEP, asked)) : STEP;
  return (
    <>
      <h1 className="acc-h1">Orders and returns</h1>
      <Suspense fallback={<AccountSkeleton />}><Orders memberId={member.id} past={past} /></Suspense>
    </>
  );
}

async function Orders({ memberId, past }: { memberId: string; past: number }) {
  const [state, finished, issues] = await Promise.all([readRentalState(memberId), pastBoxes(memberId, past + 1), listDiscIssues(memberId)]);
  const reported = new Set(issues.map((issue) => issue.lineId));
  const actions = { report: reportDamageAction, shipSingle: shipSingleAction };
  if (state.live.length === 0 && finished.length === 0) {
    const step = nextStep(state, 0);
    return (
      <EmptyState title="No orders yet" action={<ButtonLink href={state.subscription ? "/movie-que" : "/subscribe"} look="primary">{state.subscription ? "Open your queue" : "See plans"}</ButtonLink>}>
        {state.subscription ? "Place order 1 from your queue. Every box you get shows up here, with its discs, dates and tracking." : step.words.text}
      </EmptyState>
    );
  }
  return (
    <>
      {state.live.length === 0 ? <p className="acc-lede">No box is out right now.</p> : state.live.map((box) => <BoxSection key={box.id} box={box} reported={reported} actions={actions} />)}
      {finished.length > 0 ? (
        <section className="acc-section">
          <h2 className="ui-h2">Past boxes</h2>
          <PastBoxes boxes={finished.slice(0, past)} moreHref={finished.length > past ? `/my-account/orders?past=${past + STEP * 2}` : null} />
        </section>
      ) : null}
    </>
  );
}
