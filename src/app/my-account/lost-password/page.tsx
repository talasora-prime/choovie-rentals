import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthCase } from "@/components/account/AuthCase";
import { LostPasswordForm } from "@/components/account/AuthForms";
import { nextQuery } from "@/components/account/session";
import { getSessionMember } from "@/lib/account/member";
import { safeNextPath } from "@/lib/auth/next-path";
import { pageMeta } from "@/lib/seo";
import { lostPasswordAction } from "../actions";

export const metadata: Metadata = pageMeta({ title: "Reset your password", path: "/my-account/lost-password", personal: true });

export default async function Page({ searchParams }: { searchParams: Promise<{ next?: string | string[] }> }) {
  if (await getSessionMember()) redirect("/my-account/account-details");
  const next = safeNextPath((await searchParams).next);
  return (
    <AuthCase open={null} title="Reset your password" lede={<p>We email you a link to choose a new one.</p>}>
      <LostPasswordForm action={lostPasswordAction} loginHref={`/my-account${nextQuery(next)}`} />
    </AuthCase>
  );
}
