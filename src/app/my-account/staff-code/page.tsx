import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { StaffCodeForm } from "@/components/account/StaffCodeForm";
import { safeNextPath } from "@/lib/auth/next-path";
import { pageMeta } from "@/lib/seo";
import { staffLogin } from "@/lib/staff/access";
import { accountMember } from "@/components/account/session";
import { staffCodeAction } from "../actions";

export const metadata: Metadata = pageMeta({ title: "Enter your code", path: "/my-account/staff-code", personal: true });

/** The second step for the staff area. The rest of My Account is open without it. */
export default async function Page({ searchParams }: { searchParams: Promise<{ next?: string | string[] }> }) {
  const next = safeNextPath((await searchParams).next, "/staff");
  await accountMember(`/my-account/staff-code?next=${encodeURIComponent(next)}`);
  if (!(await staffLogin())?.codeNeeded) redirect(next);
  return (
    <>
      <h1 className="acc-h1">Enter your code</h1>
      <p className="acc-muted" style={{ marginBottom: 20 }}>Open the authenticator app on your phone. No phone? Use a spare code, or ask an admin to reset it.</p>
      <StaffCodeForm action={staffCodeAction} next={next} />
    </>
  );
}
