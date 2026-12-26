import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { AuthCase } from "@/components/account/AuthCase";
import { LoginForm } from "@/components/account/AuthForms";
import { WhyHere } from "@/components/account/ChosenPlan";
import { Overview } from "@/components/account/Overview";
import { AccountSkeleton } from "@/components/account/Skeleton";
import { chosenPlan, nextQuery } from "@/components/account/session";
import { listDiscIssues } from "@/lib/account/box-requests";
import { getSessionMember } from "@/lib/account/member";
import { safeNextPath } from "@/lib/auth/next-path";
import { planBySlug } from "@/lib/plans";
import { readQueue } from "@/lib/queue/queue";
import { splitQueue } from "@/lib/queue/sections";
import { readRentalState } from "@/lib/rentals/state";
import { pageMeta } from "@/lib/seo";
import { loginAction, reportDamageAction, shipSingleAction } from "./actions";

export const metadata: Metadata = pageMeta({ title: "My Account", path: "/my-account", personal: true });

type Query = { next?: string | string[]; plan?: string | string[] };

export default async function Page({ searchParams }: { searchParams: Promise<Query> }) {
  const [query, member] = await Promise.all([searchParams, getSessionMember()]);
  // Links of the first site said /my-account?plan=masterpiece.
  const plan = planBySlug(query.plan);
  const next = safeNextPath(query.next, plan ? `/subscribe/start?plan=${plan.slug}` : "/my-account");
  if (member && next !== "/my-account" && !next.startsWith("/my-account?")) redirect(next);
  if (member) return <Suspense fallback={<AccountSkeleton box />}><OverviewPage memberId={member.id} /></Suspense>;
  return (
    <AuthCase open="login" query={nextQuery(next)} title="Log in" lede={<WhyHere plan={chosenPlan(next)} next={next} />}>
      <LoginForm action={loginAction} next={next} resetHref={`/my-account/lost-password${nextQuery(next)}`} />
    </AuthCase>
  );
}

async function OverviewPage({ memberId }: { memberId: string }) {
  const [state, queue, issues] = await Promise.all([readRentalState(memberId), readQueue(memberId), listDiscIssues(memberId)]);
  const queued = state.next.ok ? splitQueue(queue, { slot: state.next.slot, size: state.next.discsPerOrder }).filter((part) => part.slot !== null).map((part) => part.ready) : [];
  return <Overview state={state} queued={queued} queueCount={queue.length} reported={new Set(issues.map((issue) => issue.lineId))} actions={{ report: reportDamageAction, shipSingle: shipSingleAction }} />;
}
