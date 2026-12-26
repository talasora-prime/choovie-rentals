import { eq } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { getSessionMember } from "@/lib/account/member";
import type { UserRole } from "@/lib/rentals/types";

export type StaffMember = { id: string; email: string; name: string; role: Exclude<UserRole, "member"> };

/** The signed-in staff person, or null. The role is read from the database on every call, never from the cookie. */
export async function currentStaff(): Promise<StaffMember | null> {
  const member = await getSessionMember();
  if (!member) return null;
  const [row] = await db().select({ role: users.role }).from(users).where(eq(users.id, member.id)).limit(1);
  if (row?.role !== "staff" && row?.role !== "admin") return null;
  return { id: member.id, email: member.email, name: member.name?.trim() || member.username, role: row.role };
}

export class NotStaffError extends Error {}

/** First line of every staff page, action and route. */
export async function requireStaff(role: "staff" | "admin" = "staff"): Promise<StaffMember> {
  const staff = await currentStaff();
  if (!staff || (role === "admin" && staff.role !== "admin")) throw new NotStaffError("Not found.");
  return staff;
}
