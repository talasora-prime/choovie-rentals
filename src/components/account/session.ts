import { redirect } from "next/navigation";
import { getSessionMember, type SessionMember } from "@/lib/account/member";
import { planBySlug, type Plan } from "@/lib/plans";

/** The member, or off to the log-in page and back to this page afterwards. The first line of every account page. */
export async function accountMember(path: string): Promise<SessionMember> {
  return (await getSessionMember()) ?? redirect(`/my-account?next=${encodeURIComponent(path)}`);
}

export const memberName = (member: Pick<SessionMember, "name" | "username">) => member.name?.trim() || member.username;

/** "?next=..." for links between the log-in pages, or nothing when it goes to My Account anyway. */
export const nextQuery = (next: string) => (next === "/my-account" ? "" : `?next=${encodeURIComponent(next)}`);

/** The plan somebody chose before logging in: it travels in the address they go to next. */
export function chosenPlan(next: string): Plan | null {
  const [path, query] = next.split("?", 2);
  return path!.startsWith("/subscribe") ? planBySlug(new URLSearchParams(query).get("plan")) : null;
}
