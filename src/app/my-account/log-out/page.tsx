import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Button, ButtonLink } from "@/components/ui";
import { getSessionMember } from "@/lib/account/member";
import { pageMeta } from "@/lib/seo";
import { logoutAction } from "../actions";

export const metadata: Metadata = pageMeta({ title: "Log out", path: "/my-account/log-out", personal: true });

/** Old links to /my-account/customer-logout come here. A link alone never logs anybody out. */
export default async function Page() {
  if (!(await getSessionMember())) redirect("/my-account");
  return (
    <div className="acc-section">
      <h1 className="acc-h1">Log out?</h1>
      <form action={logoutAction} className="acc-buttons">
        <Button type="submit" look="primary">Log out</Button>
        <ButtonLink href="/my-account" look="quiet">Stay logged in</ButtonLink>
      </form>
    </div>
  );
}
