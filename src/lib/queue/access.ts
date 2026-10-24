import type { Plan } from "@/lib/plans";

export const LOGIN_REDIRECT = "/my-account?next=/movie-que";
export const SUBSCRIBE_REDIRECT = "/subscribe";

export type QueueAccess =
  | { decision: "login" }
  | { decision: "subscribe" }
  | { decision: "ok"; plan: Plan };

/** Logged-out visitors sign in. Only an active subscription may open the queue. */
export function decideQueueAccess(
  userId: string | null,
  status: "active" | "paused" | "cancelled" | null,
  plan: Plan | null,
): QueueAccess {
  if (!userId) return { decision: "login" };
  if (status !== "active" || !plan) return { decision: "subscribe" };
  return { decision: "ok", plan };
}
