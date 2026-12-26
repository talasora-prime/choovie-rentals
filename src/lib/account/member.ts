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
  selectedPlanSlug: string | null;
};

let testMember: string | null | undefined;

/** Tests only: act as this member, or as a visitor with null. undefined goes back to the real session. */
export function setSessionMemberForTests(memberId: string | null | undefined): void {
  if (process.env.NODE_ENV === "production") throw new Error("The session cannot be set in production.");
  testMember = memberId;
}

/** The signed-in member from the Auth.js session, re-read from the database. */
export const getSessionMember = cache(async (): Promise<SessionMember | null> => {
  if (testMember !== undefined) return testMember ? readMember(testMember) : null;
  let session: { user?: { id?: string } } | null = null;
  try {
    session = await auth();
  } catch (error) {
    // Route handlers called outside Next.js have no request store, so there is no session.
    if (error instanceof Error && error.message.includes("outside a request scope")) return null;
    throw error;
  }
  const id = session?.user?.id;
  return id ? readMember(id) : null;
});

async function readMember(id: string): Promise<SessionMember | null> {
  const [row] = await db()
    .select({
      id: users.id,
      email: users.email,
      name: users.name,
      username: users.username,
      selectedPlanSlug: users.selectedPlanSlug,
    })
    .from(users)
    .where(eq(users.id, id))
    .limit(1);
  return row ?? null;
}

export async function requireMember(): Promise<SessionMember> {
  const member = await getSessionMember();
  if (!member) throw new Error("Sign in to continue.");
  return member;
}

/**
 * Header account control. Guests see Login. A signed-in member sees the same
 * name as My Account: display name, or username when the display name is blank.
 */
export async function readHeaderAccountLink(): Promise<{ href: "/my-account"; label: string; signedIn: boolean }> {
  try {
    const member = await getSessionMember();
    if (!member) return { href: "/my-account", label: "Login", signedIn: false };
    return { href: "/my-account", label: member.name?.trim() || member.username, signedIn: true };
  } catch {
    const session = await auth();
    if (!session?.user?.id) return { href: "/my-account", label: "Login", signedIn: false };
    return {
      href: "/my-account",
      label: session.user.name?.trim() || session.user.username?.trim() || "Account",
      signedIn: true,
    };
  }
}
