import type { Metadata } from "next";
import { getSessionMember } from "@/lib/account/member";
import { AccountHeading } from "./account-heading";
import { AccountNav } from "./account-nav";

export const metadata: Metadata = { title: "My account" };
export const dynamic = "force-dynamic";

export default async function AccountLayout({ children }: { children: React.ReactNode }) {
  const member = await getSessionMember();
  if (!member) return children;
  const name = member.name?.trim() || member.username;
  return (
    <div className="w-full px-4 py-7 sm:py-8 xl:px-20">
      <AccountHeading />
      <div className="mt-6 grid items-start gap-6 lg:mt-8 lg:grid-cols-[15.5rem_minmax(0,1fr)] lg:gap-8">
        <AccountNav name={name} />
        <div className="grid min-w-0 gap-6">{children}</div>
      </div>
    </div>
  );
}
