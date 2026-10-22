import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getSessionMember } from "@/lib/account/member";
import { safeAccountPath, withPlan } from "@/lib/account/paths";
import { dollars, planBySlug } from "@/lib/plans";
import { registerAction } from "../actions";
import { CompactAuth } from "../compact-auth";
import { RegisterForm } from "../register-form";

export const metadata: Metadata = { title: "Create an account" };

export default async function RegisterPage({ searchParams }: { searchParams: Promise<{ plan?: string; next?: string }> }) {
  const query = await searchParams;
  const plan = planBySlug(query.plan)?.slug ?? null;
  const nextPath = safeAccountPath(query.next);
  const member = await getSessionMember();
  if (member) redirect(withPlan(nextPath, plan));
  const selected = planBySlug(plan);
  return (
    <CompactAuth
      mode="register"
      plan={plan}
      nextPath={nextPath}
      heading="Join Choovie"
      lede={<span className="font-normal text-white/66">Create your Choovie account.</span>}
      notice={
        selected ? (
          <p>
            Selected plan: {selected.name} ({dollars(selected.priceCents)}/month). It stays with this account after you sign in.
          </p>
        ) : null
      }
    >
      <RegisterForm plan={plan} nextPath={nextPath} action={registerAction} />
    </CompactAuth>
  );
}
