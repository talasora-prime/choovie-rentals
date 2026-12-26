import { AuthError } from "next-auth";
import { cookies } from "next/headers";
import { signIn } from "@/auth";
import { TOO_MANY } from "./limits";
import { LOGIN_FAILURE, REMEMBER_MAX_AGE_SECONDS } from "./session-duration";
import { findUserByIdentifier } from "./users";

/** `staff`: works here, so the staff area is the page they came for. Every staff page checks the role itself. */
export type LoginResult = { ok: true; staff: boolean } | { ok: false; code: "wrong" | "too_many"; error: string };

/**
 * Check the password and set the session cookie. Only in a server action or a route, and it does not redirect.
 * The limits and the check itself live in src/auth.ts, so /api/auth/callback/credentials can't go around them.
 */
export async function logIn(input: { identifier: string; password: string; remember: boolean }): Promise<LoginResult> {
  try {
    await signIn("credentials", { identifier: input.identifier, password: input.password, remember: input.remember ? "1" : "0", redirect: false });
  } catch (error) {
    if (!(error instanceof AuthError)) throw error;
    return (error as { code?: string }).code === "too_many" ? { ok: false, code: "too_many", error: TOO_MANY } : { ok: false, code: "wrong", error: LOGIN_FAILURE };
  }
  await keepCookie(input.remember);
  const user = await findUserByIdentifier(input.identifier);
  return { ok: true, staff: user !== null && user.role !== "member" };
}

/** Auth.js always writes a 30-day cookie. Without "remember me" it must end with the browser session. */
async function keepCookie(remember: boolean): Promise<void> {
  const jar = await cookies();
  for (const name of ["authjs.session-token", "__Secure-authjs.session-token"]) {
    const value = jar.get(name)?.value;
    if (!value) continue;
    jar.set(name, value, { httpOnly: true, sameSite: "lax", path: "/", secure: name.startsWith("__Secure-"), ...(remember ? { maxAge: REMEMBER_MAX_AGE_SECONDS } : {}) });
  }
}
