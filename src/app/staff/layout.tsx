import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { logoutAction } from "@/app/my-account/actions";
import { FindField } from "@/components/staff/FindField";
import { StaffNav } from "@/components/staff/StaffNav";
import { requireStaff } from "@/lib/staff/access";
import "@/components/staff/staff.css";

export const metadata: Metadata = { robots: { index: false, follow: false } };

/** Every page inside checks the role again: a layout does not run on each navigation. */
export default async function StaffLayout({ children }: { children: ReactNode }) {
  const staff = await requireStaff();
  return (
    <div className="st-app">
      <a href="#staff-page" className="site-skip">Skip to content</a>
      <div className="st-side">
        <Link href="/staff" className="st-brand">
          <img src="/choovie-logo.svg" alt="Choovie staff" width={708} height={136} />
        </Link>
        <FindField />
        <StaffNav />
        <div className="st-me">
          <p>{staff.name}, {staff.role}</p>
          <Link href="/">Go to the shop</Link>
          <form action={logoutAction}><button type="submit">Log out</button></form>
        </div>
      </div>
      <div id="staff-page" tabIndex={-1} className="st-main">{children}</div>
    </div>
  );
}
