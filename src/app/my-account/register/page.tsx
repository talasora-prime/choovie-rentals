import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthCase } from "@/components/account/AuthCase";
import { RegisterForm } from "@/components/account/AuthForms";
import { WhyHere } from "@/components/account/ChosenPlan";
import { chosenPlan, nextQuery } from "@/components/account/session";
import { getSessionMember } from "@/lib/account/member";
import { safeNextPath } from "@/lib/auth/next-path";
import { planBySlug } from "@/lib/plans";
import { pageMeta } from "@/lib/seo";
import { registerAction } from "../actions";

export const metadata: Metadata = pageMeta({ title: "Create an account", path: "/my-account/register", personal: true });

export default async function Page({ searchParams }: { searchParams: Promise<{ next?: string | string[]; plan?: string | string[] }> }) {
  const query = await searchParams;
  const plan = planBySlug(query.plan);
  const next = safeNextPath(query.next, plan ? `/subscribe/start?plan=${plan.slug}` : "/my-account");
  if (await getSessionMember()) redirect(next);
  return (
    <AuthCase open="register" query={nextQuery(next)} title="Create an account" lede={<WhyHere plan={chosenPlan(next)} next={next} signUp />}>
      <RegisterForm action={registerAction} next={next} />
    </AuthCase>
  );
}
