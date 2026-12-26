import type { ReactNode } from "react";
import { AccountTabs } from "@/components/account/AccountTabs";
import { memberName } from "@/components/account/session";
import { getSessionMember } from "@/lib/account/member";
import { logoutAction } from "./actions";
import "@/components/account/account.css";

/** Logged out, the pages bring their own look: log in, create an account, reset. */
export default async function AccountLayout({ children }: { children: ReactNode }) {
  const member = await getSessionMember();
  if (!member) return children;
  return (
    <div className="ui-wrap acc">
      <div className="acc-top">
        <p className="acc-who">{memberName(member)}</p>
        <form action={logoutAction}><button type="submit" className="acc-link acc-logout">Log out</button></form>
      </div>
      <AccountTabs />
      <div className="acc-page">{children}</div>
    </div>
  );
}
