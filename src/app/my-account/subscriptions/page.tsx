import { redirect } from "next/navigation";
import { getSessionMember } from "@/lib/account/member";
import { readMemberPlanStatus } from "@/lib/account/plan-status";
import { planBySlug } from "@/lib/plans";
import { cancelPlanAction, changePlanAction, pausePlanAction } from "../actions";
import { SubscriptionsView } from "../subscriptions-view";

export default async function SubscriptionsPage({ searchParams }: { searchParams: Promise<{ plan?: string }> }) {
  const member = await getSessionMember();
  const queryPlan = planBySlug((await searchParams).plan)?.slug ?? null;
  if (!member) redirect(queryPlan ? `/my-account?plan=${queryPlan}&next=/my-account/subscriptions` : "/my-account?next=/my-account/subscriptions");
  const status = await readMemberPlanStatus(member.id);
  const selectedPlan = status.subscription ? status.selectedPlan : planBySlug(queryPlan) ?? status.selectedPlan;
  return (
    <SubscriptionsView
      status={{ ...status, selectedPlan }}
      changeAction={changePlanAction}
      pauseAction={pausePlanAction}
      cancelAction={cancelPlanAction}
    />
  );
}
