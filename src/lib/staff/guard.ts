// First line of every staff action in the catalog, codes, emails and jobs screens.
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { fromOurSite } from "@/lib/auth/origin";
import { requireStaff, type StaffMember } from "./access";

let testHeaders: Headers | undefined;

/** Tests only: the request headers an action sees. Undefined goes back to the real request. */
export function setActionHeadersForTests(value: Headers | undefined): void {
  if (process.env.NODE_ENV === "production") throw new Error("The headers cannot be replaced in production.");
  testHeaders = value;
}

/**
 * The staff person, or a 404. A layout does not protect an action: anyone can send its request directly, so the role is read here.
 * Next.js lets a request without an Origin header through, so our own same-site check runs too.
 */
export async function staffAction(role: "staff" | "admin" = "staff"): Promise<StaffMember> {
  const staff = await requireStaff(role);
  if (!fromOurSite(new Request("http://unknown.invalid/", { method: "POST", headers: new Headers(testHeaders ?? (await headers())) }))) notFound();
  return staff;
}
