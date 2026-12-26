import type { Metadata } from "next";
import { Suspense } from "react";
import { FeeList, PaymentList } from "@/components/account/MoneyList";
import { PlanPanel } from "@/components/account/PlanPanel";
import { AccountSkeleton } from "@/components/account/Skeleton";
import { accountMember } from "@/components/account/session";
import { UnpaidMonthNotice } from "@/components/account/UnpaidMonthNotice";
import { readUnpaidMonth } from "@/lib/account/renewal";
import { listFees, listPayments } from "@/lib/account/records";
import { monthIsOver } from "@/lib/account/period";
import { now } from "@/lib/clock";
import { gatewayName } from "@/lib/payments";
import { readRentalState } from "@/lib/rentals/state";
import { pageMeta } from "@/lib/seo";
import { cancelPlanAction, keepPlanAction, pausePlanAction, payMonthAction, resumePlanAction, shipSingleAction } from "../actions";

export const metadata: Metadata = pageMeta({ title: "Your plan", path: "/my-account/subscriptions", personal: true });

const actions = { pause: pausePlanAction, resume: resumePlanAction, cancel: cancelPlanAction, keep: keepPlanAction, shipSingle: shipSingleAction };

export default async function Page() {
  const member = await accountMember("/my-account/subscriptions");
  return (
    <>
      <h1 className="acc-h1">Your plan</h1>
      <Suspense fallback={<AccountSkeleton />}><Plan memberId={member.id} /></Suspense>
    </>
  );
}

async function Plan({ memberId }: { memberId: string }) {
  const [state, payments, fees, unpaid] = await Promise.all([readRentalState(memberId), listPayments(memberId), listFees(memberId), readUnpaidMonth(memberId)]);
  return (
    <>
      {unpaid ? <UnpaidMonthNotice unpaid={unpaid} pay={payMonthAction} /> : null}
      <PlanPanel state={state} monthOver={Boolean(state.subscription && monthIsOver(state.subscription))} preview={gatewayName() === "preview"} today={now()} actions={actions} />
      <FeeList fees={fees} />
      <section className="acc-section">
        <h2 className="ui-h3">Payments</h2>
        <PaymentList payments={payments} />
      </section>
    </>
  );
}
