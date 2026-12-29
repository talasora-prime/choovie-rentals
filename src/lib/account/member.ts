import { cache } from "react";
import { eq, sql } from "drizzle-orm";
import { auth } from "@/auth";
import { db } from "@/db";
import { endedLogins, users } from "@/db/schema";

export type SessionMember = {
  id: string;
  email: string;
  name: string | null;
  username: string;
  /** Works here: may open the staff area. What they may do there is checked again on every page. */
  staff: boolean;
  emailConfirmed: boolean;
};

let testMember: string | null | undefined;

/** Tests only: act as this member, or as a visitor with null. undefined goes back to the real session. */
export function setSessionMemberForTests(memberId: string | null | undefined): void {
  if (process.env.NODE_ENV === "production") throw new Error("The session cannot be set in production.");
  testMember = memberId;
}

/** The signed-in member, read from the database each time. Log out ends one login, a password change ends them all. */
export const getSessionMember = cache(async (): Promise<SessionMember | null> => {
  if (testMember !== undefined) return testMember ? memberOfSession(testMember) : null;
  const session = await readSession();
  return session?.user?.id ? memberOfSession(session.user.id, session.user) : null;
});

export async function readSession() {
  try {
    return await auth();
  } catch (error) {
    // Route handlers called outside Next.js have no request store, so there is no session.
    if (error instanceof Error && error.message.includes("outside a request scope")) return null;
    throw error;
  }
}

/**
 * Null when this login was logged out, or every login since it began. A cookie from before logins had an id must log in again.
 * Everything is one query, so without the database there is an error and never a member.
 */
export async function memberOfSession(id: string, login?: { version: number; loginId: string }): Promise<SessionMember | null> {
  if (login && !login.loginId) return null;
  const [row] = await db()
    .select({ id: users.id, email: users.email, name: users.name, username: users.username, role: users.role, sessionVersion: users.sessionVersion, confirmedAt: users.emailConfirmedAt, ended: login ? sql<boolean>`exists (select 1 from ${endedLogins} where ${endedLogins.id} = ${login.loginId})` : sql<boolean>`false` })
    .from(users)
    .where(eq(users.id, id))
    .limit(1);
  if (!row || row.ended || (login && login.version !== row.sessionVersion)) return null;
  return { id: row.id, email: row.email, name: row.name, username: row.username, staff: row.role !== "member", emailConfirmed: row.confirmedAt !== null };
}

export async function requireMember(): Promise<SessionMember> {
  const member = await getSessionMember();
  if (!member) throw new Error("Log in to continue.");
  return member;
}

/** The account link in the header: "Log in", or the member's name. */
export async function readHeaderAccountLink(): Promise<{ href: "/my-account"; label: string; signedIn: boolean }> {
  const member = await getSessionMember().catch(() => null);
  return { href: "/my-account", label: member ? member.name?.trim() || member.username : "Log in", signedIn: member !== null };
}
