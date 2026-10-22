import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getSessionMember } from "@/lib/account/member";
import { safeAccountPath, withPlan } from "@/lib/account/paths";
import { planBySlug } from "@/lib/plans";
import { authHref } from "../auth-links";
import { requestResetAction } from "../actions";
import { CompactAuth } from "../compact-auth";
import { ResetRequestForm } from "../reset-forms";

export const metadata: Metadata = { title: "Forgot Password" };

export default async function LostPasswordPage({ searchParams }: { searchParams: Promise<{ plan?: string; next?: string }> }) {
  const query = await searchParams;
  const plan = planBySlug(query.plan)?.slug ?? null;
  const nextPath = safeAccountPath(query.next);
  if (await getSessionMember()) redirect(withPlan(nextPath, plan));
  return (
    <CompactAuth
      mode="lost"
      plan={plan}
      nextPath={nextPath}
      heading="Forgot Password"
      lede={
        <span className="font-normal text-white/66">
          Enter your username or email. If an account matches, a reset link is stored for local testing. No email is sent.
        </span>
      }
      after={
        <a href={authHref("/my-account", plan, nextPath)} className="text-[#ce9143] underline">
          Back to Login
        </a>
      }
    >
      <ResetRequestForm action={requestResetAction} />
    </CompactAuth>
  );
}
