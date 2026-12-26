import { eq, sql } from "drizzle-orm";
import { signOut } from "@/auth";
import { db } from "@/db";
import { users } from "@/db/schema";
import { readSession } from "@/lib/account/member";
import { endLogin } from "./ended-logins";

/**
 * End this login and take the cookie away. Other devices stay logged in. Only in a server action.
 * The database goes first: when it is down this fails, and nobody believes they are logged out while a copied cookie still works.
 */
export async function logOut(): Promise<void> {
  const user = (await readSession())?.user;
  if (user?.loginId) await endLogin(user.loginId, user.loginEnds);
  await signOut({ redirect: false });
}

/** End every login of this member, also this one. */
export async function logOutEverywhere(memberId: string): Promise<void> {
  await db().update(users).set({ sessionVersion: sql`${users.sessionVersion} + 1` }).where(eq(users.id, memberId));
  await signOut({ redirect: false });
}
