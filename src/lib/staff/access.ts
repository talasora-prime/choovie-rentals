import { and, eq, isNotNull, sql } from "drizzle-orm";
import { refresh } from "next/cache";
import { cookies, headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { db } from "@/db";
import { staffSecondSteps, staffTwoStep, users } from "@/db/schema";
import { getSessionMember, readSession } from "@/lib/account/member";
import { safeNextPath } from "@/lib/auth/next-path";
import type { UserRole } from "@/lib/rentals/types";
import type { AnswerLink } from "./form";

export type StaffMember = { id: string; email: string; name: string; role: Exclude<UserRole, "member"> };

export type LoginEnded = { ok: false; message: string; link: AnswerLink };

/** One login of one person. `ends` is when its cookie expires. */
export type StaffLogin = { id: string; loginId: string | null; ends: Date };

let testSession: StaffLogin | null | undefined;
let testPage = "/staff";

/** Tests only: who is signed in, on which page and with which login. The role still comes from the database. Undefined goes back to the real session. */
export function setStaffSessionForTests(memberId: string | null | undefined, page = "/staff", loginId: string | null = null): void {
  if (process.env.NODE_ENV === "production") throw new Error("The session cannot be replaced in production.");
  testSession = memberId ? { id: memberId, loginId, ends: new Date("2099-01-01T00:00:00Z") } : (memberId as null | undefined);
  testPage = page;
}

async function currentLogin(): Promise<StaffLogin | null> {
  if (testSession !== undefined) return testSession;
  const member = await getSessionMember();
  if (!member) return null;
  const user = (await readSession())?.user;
  return { id: member.id, loginId: user?.loginId || null, ends: new Date((user?.loginEnds ?? 0) * 1000) };
}

/** The signed-in staff person, or null. The role is read from the database on every call, never from the cookie. */
export async function currentStaff(): Promise<StaffMember | null> {
  const login = await currentLogin();
  const found = login && (await staffOf(login));
  return found && !found.codeNeeded ? found.staff : null;
}

/** For the page that asks for the code, and for setting it up: who it is, also before the second step. */
export async function staffLogin(): Promise<{ login: StaffLogin; staff: StaffMember; codeNeeded: boolean } | null> {
  const login = await currentLogin();
  const found = login && (await staffOf(login));
  return found && { login, ...found };
}

/** `codeNeeded`: this person uses two-step login, and this login has not shown a code yet. */
async function staffOf({ id, loginId }: StaffLogin): Promise<{ staff: StaffMember; codeNeeded: boolean } | null> {
  const [row] = await db()
    .select({
      id: users.id, email: users.email, name: users.name, username: users.username, role: users.role, twoStep: staffTwoStep.memberId,
      passed: loginId ? sql<boolean>`exists (select 1 from ${staffSecondSteps} where ${staffSecondSteps.loginId} = ${loginId} and ${staffSecondSteps.memberId} = ${users.id})` : sql<boolean>`false`,
    })
    .from(users)
    .leftJoin(staffTwoStep, and(eq(staffTwoStep.memberId, users.id), isNotNull(staffTwoStep.confirmedAt)))
    .where(eq(users.id, id))
    .limit(1);
  if (row?.role !== "staff" && row?.role !== "admin") return null;
  return { staff: { id: row.id, email: row.email, name: row.name?.trim() || row.username, role: row.role }, codeNeeded: row.twoStep !== null && !row.passed };
}

/** What this browser remembers about the staff area. */
export const staffCookie = async (name: string): Promise<string | undefined> => (testSession === undefined ? (await cookies()).get(name)?.value : undefined);

/** `path` with the way back to this staff page. src/proxy.ts notes the address; an action is sent to the address of its page. */
async function backHere(path: "/my-account" | "/my-account/staff-code"): Promise<string> {
  const page = safeNextPath(testSession === undefined ? (await headers()).get("x-page") : testPage, "/staff");
  return `${path}?next=${encodeURIComponent(/^\/staff([/?]|$)/.test(page) ? page : "/staff")}`;
}

/** First line of every staff page and of the layout. Signed-out visitors log in first, members get the normal 404. */
export async function requireStaff(role: "staff" | "admin" = "staff"): Promise<StaffMember> {
  const login = await currentLogin();
  if (!login) redirect(await backHere("/my-account"));
  const found = await staffOf(login);
  if (!found) notFound();
  if (found.codeNeeded) redirect(await backHere("/my-account/staff-code"));
  if (role === "admin" && found.staff.role !== "admin") notFound();
  return found.staff;
}

/** What a staff action answers when the login has ended or still needs its code: a link that opens in a new tab, so nothing typed or scanned is lost. Null while signed in. */
export async function loginEnded(): Promise<LoginEnded | null> {
  const login = await currentLogin();
  if (!login) return { ok: false, message: "Your login has ended.", link: { href: await backHere("/my-account"), label: "Log in again", newTab: true } };
  if (!(await staffOf(login))?.codeNeeded) return null;
  return { ok: false, message: "Your login needs a code from your phone.", link: { href: await backHere("/my-account/staff-code"), label: "Enter the code", newTab: true } };
}

/** After a change: send the page again with the action's answer. */
export function refreshPage(): void {
  if (testSession === undefined) refresh();
}
