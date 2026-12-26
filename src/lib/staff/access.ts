import { eq } from "drizzle-orm";
import { refresh } from "next/cache";
import { notFound } from "next/navigation";
import { db } from "@/db";
import { users } from "@/db/schema";
import { getSessionMember } from "@/lib/account/member";
import type { UserRole } from "@/lib/rentals/types";

export type StaffMember = { id: string; email: string; name: string; role: Exclude<UserRole, "member"> };

let testSession: string | null | undefined;

/** Tests only: who is signed in. The role still comes from the database. Undefined goes back to the real session. */
export function setStaffSessionForTests(memberId: string | null | undefined): void {
  if (process.env.NODE_ENV === "production") throw new Error("The session cannot be replaced in production.");
  testSession = memberId;
}

/** The signed-in staff person, or null. The role is read from the database on every call, never from the cookie. */
export async function currentStaff(): Promise<StaffMember | null> {
  const id = testSession === undefined ? (await getSessionMember())?.id : testSession;
  if (!id) return null;
  const [row] = await db().select({ id: users.id, email: users.email, name: users.name, username: users.username, role: users.role }).from(users).where(eq(users.id, id)).limit(1);
  if (row?.role !== "staff" && row?.role !== "admin") return null;
  return { id: row.id, email: row.email, name: row.name?.trim() || row.username, role: row.role };
}

/** First line of every staff page, action and route. Everyone else gets the normal 404, which gives nothing away. */
export async function requireStaff(role: "staff" | "admin" = "staff"): Promise<StaffMember> {
  const staff = await currentStaff();
  if (!staff || (role === "admin" && staff.role !== "admin")) notFound();
  return staff;
}

/** After a change: send the page again with the action's answer. */
export function refreshPage(): void {
  if (testSession === undefined) refresh();
}
