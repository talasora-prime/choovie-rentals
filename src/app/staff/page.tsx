import type { Metadata } from "next";
import { StaffHead } from "@/components/staff/parts";
import { requireStaff } from "@/lib/staff/access";

export const metadata: Metadata = { title: "Today" };

export default async function TodayPage() {
  await requireStaff();
  return <StaffHead title="Today" />;
}
