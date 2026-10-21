import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getSessionMember } from "@/lib/account/member";
import { completeResetAction } from "../actions";
import { CompactAuth } from "../compact-auth";
import { ResetCompleteForm } from "../reset-forms";

export const metadata: Metadata = { title: "Choose a new password" };

// Compact-card adaptation. Reset completion has no 1106 frame.
export default async function ResetPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  if (await getSessionMember()) redirect("/my-account");
  const token = (await searchParams).token ?? "";
  return (
    <CompactAuth
      mode="reset"
      plan={null}
      heading="Choose a new password"
      after={
        <a href="/my-account/lost-password" className="text-[#ce9143] underline">
          Request another reset
        </a>
      }
    >
      {token ? (
        <ResetCompleteForm token={token} action={completeResetAction} />
      ) : (
        <p role="alert" className="text-sm text-[#feba55]">
          Error: This reset link is invalid or expired.
        </p>
      )}
    </CompactAuth>
  );
}
