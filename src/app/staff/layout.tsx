import type { Metadata } from "next";
import type { ReactNode } from "react";
import { SIDE_COOKIE, sideOf } from "@/components/staff/nav";
import { StaffShell } from "@/components/staff/StaffShell";
import { requireStaff, staffCookie } from "@/lib/staff/access";
import { readOpenWork } from "@/lib/staff/work";
import "@/components/staff/staff.css";

export const metadata: Metadata = { robots: { index: false, follow: false } };

/** Every page inside checks the role again: a layout does not run on each navigation. */
export default async function StaffLayout({ children }: { children: ReactNode }) {
  const { name, role } = await requireStaff();
  const [work, side] = await Promise.all([readOpenWork(), staffCookie(SIDE_COOKIE)]);
  return <StaffShell staff={{ name, role }} side={sideOf(side)} work={work}>{children}</StaffShell>;
}
