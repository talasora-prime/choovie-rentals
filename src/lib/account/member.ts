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

/** The signed-in member from the Auth.js session, re-read from the database. */
export const getSessionMember = cache(async (): Promise<SessionMember | null> => {
  let session: { user?: { id?: string } } | null = null;
  try {
    session = await auth();
  } catch (error) {
    // Route handlers called outside Next.js have no request store, so there is no session.
    if (error instanceof Error && error.message.includes("outside a request scope")) return null;
    throw error;
  }
  const id = session?.user?.id;
  if (!id) return null;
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
});

export async function requireMember(): Promise<SessionMember> {
  const member = await getSessionMember();
  if (!member) throw new Error("Sign in to continue.");
  return member;
}

/**
 * Proposed header hook for the Header card. SiteHeader is not changed here.
 * Jian can read this and keep the link pointed at /my-account.
 */
export async function readHeaderAccountLink(): Promise<{ href: "/my-account"; label: "Login" | "Account" }> {
  const session = await auth();
  return { href: "/my-account", label: session?.user?.id ? "Account" : "Login" };
}
