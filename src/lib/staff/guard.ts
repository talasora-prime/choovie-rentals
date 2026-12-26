// First line of every staff action.
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { fromOurSite } from "@/lib/auth/origin";
import { loginEnded, requireStaff, type LoginEnded, type StaffMember } from "./access";

let testHeaders: Headers | undefined;

/** Tests only: the request headers an action sees. Undefined goes back to the real request. */
export function setActionHeadersForTests(value: Headers | undefined): void {
  if (process.env.NODE_ENV === "production") throw new Error("The headers cannot be replaced in production.");
  testHeaders = value;
}

/**
 * Who does it. A layout does not protect an action: anyone can send its request directly, so the role is read here. Members and
 * requests from other sites get a 404. When the login has ended, `ended` is the answer to give back.
 * Next.js lets a request without an Origin header through, so our own same-site check runs too.
 */
export async function staffAction(role: "staff" | "admin" = "staff"): Promise<{ staff: StaffMember; ended: null } | { staff: null; ended: LoginEnded }> {
  if (!fromOurSite(new Request("http://unknown.invalid/", { method: "POST", headers: new Headers(testHeaders ?? (await headers())) }))) notFound();
  const ended = await loginEnded();
  return ended ? { staff: null, ended } : { staff: await requireStaff(role), ended: null };
}
