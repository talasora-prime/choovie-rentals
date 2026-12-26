import { cache } from "react";
import { eq } from "drizzle-orm";
import { auth } from "@/auth";
import { db } from "@/db";
import { users } from "@/db/schema";

export type SessionMember = {
  id: string;
  email: string;
  name: string | null;
  username: string;
};

let testMember: string | null | undefined;

/** Tests only: act as this member, or as a visitor with null. undefined goes back to the real session. */
export function setSessionMemberForTests(memberId: string | null | undefined): void {
  if (process.env.NODE_ENV === "production") throw new Error("The session cannot be set in production.");
  testMember = memberId;
}

/** The signed-in member, read from the database each time. A password change ends every older session. */
export const getSessionMember = cache(async (): Promise<SessionMember | null> => {
  if (testMember !== undefined) return testMember ? memberOfSession(testMember) : null;
  const session = await readSession();
  return session?.user?.id ? memberOfSession(session.user.id, session.user.version) : null;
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

/** Null when the password changed since this session began. */
export async function memberOfSession(id: string, version?: number): Promise<SessionMember | null> {
  const [row] = await db()
    .select({ id: users.id, email: users.email, name: users.name, username: users.username, sessionVersion: users.sessionVersion })
    .from(users)
    .where(eq(users.id, id))
    .limit(1);
  if (!row || (version !== undefined && version !== row.sessionVersion)) return null;
  const { sessionVersion: _version, ...member } = row;
  return member;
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
