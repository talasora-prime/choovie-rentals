import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { AuthCase } from "@/components/account/AuthCase";
import { LoginForm } from "@/components/account/AuthForms";
import { WhyHere } from "@/components/account/ChosenPlan";
import { Overview } from "@/components/account/Overview";
import { AccountSkeleton } from "@/components/account/Skeleton";
import { chosenPlan, nextQuery } from "@/components/account/session";
import { UnpaidMonthNotice } from "@/components/account/UnpaidMonthNotice";
import { listDiscIssues } from "@/lib/account/box-requests";
import { getSessionMember } from "@/lib/account/member";
import { readUnpaidMonth } from "@/lib/account/renewal";
import { safeNextPath } from "@/lib/auth/next-path";
import { planBySlug } from "@/lib/plans";
import { readQueue } from "@/lib/queue/queue";
import { splitQueue } from "@/lib/queue/sections";
import { readRentalState } from "@/lib/rentals/state";
import { pageMeta } from "@/lib/seo";
import { loginAction, payMonthAction, reportDamageAction, shipSingleAction } from "./actions";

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
    <AuthCase open="login" query={nextQuery(next)} title="Log in" lede={<><WhyHere plan={chosenPlan(next)} next={next} /><p>New here? <Link prefetch={false} href={`/my-account/register${nextQuery(next)}`} className="acc-link">Create an account</Link></p></>}>
      <LoginForm action={loginAction} next={next} resetHref={`/my-account/lost-password${nextQuery(next)}`} />
    </AuthCase>
  );
}

async function OverviewPage({ memberId }: { memberId: string }) {
  const [state, queue, issues, unpaid] = await Promise.all([readRentalState(memberId), readQueue(memberId), listDiscIssues(memberId), readUnpaidMonth(memberId)]);
  // Without a plan, or while it is paused, the drawing still shows the discs already lined up.
  const open = state.live.find((box) => box.status === "open");
  const next = state.next.ok ? { slot: state.next.slot, size: state.next.discsPerOrder } : { slot: open?.orders.length ? (2 as const) : (1 as const), size: open?.discsPerOrder ?? state.subscription?.plan.atATime ?? 6 };
  const queued = splitQueue(queue, next).filter((part) => part.slot !== null).map((part) => part.ready);
  return <Overview before={unpaid ? <UnpaidMonthNotice unpaid={unpaid} pay={payMonthAction} /> : null} state={state} queued={queued} queueCount={queue.length} reported={new Set(issues.map((issue) => issue.lineId))} actions={{ report: reportDamageAction, shipSingle: shipSingleAction }} />;
}
