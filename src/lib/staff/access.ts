import { eq } from "drizzle-orm";
import { refresh } from "next/cache";
import { cookies, headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { db } from "@/db";
import { users } from "@/db/schema";
import { getSessionMember } from "@/lib/account/member";
import { safeNextPath } from "@/lib/auth/next-path";
import type { UserRole } from "@/lib/rentals/types";
import type { AnswerLink } from "./form";

export type StaffMember = { id: string; email: string; name: string; role: Exclude<UserRole, "member"> };

export type LoginEnded = { ok: false; message: string; link: AnswerLink };

let testSession: string | null | undefined;
let testPage = "/staff";

/** Tests only: who is signed in, and on which page. The role still comes from the database. Undefined goes back to the real session. */
export function setStaffSessionForTests(memberId: string | null | undefined, page = "/staff"): void {
  if (process.env.NODE_ENV === "production") throw new Error("The session cannot be replaced in production.");
  testSession = memberId;
  testPage = page;
}

const sessionId = async () => (testSession === undefined ? (await getSessionMember())?.id : testSession) ?? null;

/** The signed-in staff person, or null. The role is read from the database on every call, never from the cookie. */
export async function currentStaff(): Promise<StaffMember | null> {
  const id = await sessionId();
  return id ? staffById(id) : null;
}

async function staffById(id: string): Promise<StaffMember | null> {
  const [row] = await db().select({ id: users.id, email: users.email, name: users.name, username: users.username, role: users.role }).from(users).where(eq(users.id, id)).limit(1);
  if (row?.role !== "staff" && row?.role !== "admin") return null;
  return { id: row.id, email: row.email, name: row.name?.trim() || row.username, role: row.role };
}

/** What this browser remembers about the staff area. */
export const staffCookie = async (name: string): Promise<string | undefined> => (testSession === undefined ? (await cookies()).get(name)?.value : undefined);

/** The login page, and from there back to this staff page. src/proxy.ts notes the address; an action is sent to the address of its page. */
async function loginHref(): Promise<string> {
  const page = safeNextPath(testSession === undefined ? (await headers()).get("x-page") : testPage, "/staff");
  return `/my-account?next=${encodeURIComponent(/^\/staff([/?]|$)/.test(page) ? page : "/staff")}`;
}

/** First line of every staff page and of the layout. Signed-out visitors log in first, members get the normal 404. */
export async function requireStaff(role: "staff" | "admin" = "staff"): Promise<StaffMember> {
  const id = await sessionId();
  if (!id) redirect(await loginHref());
  const staff = await staffById(id);
  if (!staff || (role === "admin" && staff.role !== "admin")) notFound();
  return staff;
}

/** What a staff action answers when the login has ended: a link to log in in a new tab, so nothing typed or scanned is lost. Null while signed in. */
export async function loginEnded(): Promise<LoginEnded | null> {
  if (await sessionId()) return null;
  return { ok: false, message: "Your login has ended.", link: { href: await loginHref(), label: "Log in again", newTab: true } };
}

/** After a change: send the page again with the action's answer. */
export function refreshPage(): void {
  if (testSession === undefined) refresh();
}
