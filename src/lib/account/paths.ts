import { planBySlug } from "@/lib/plans";

export const ACCOUNT_PATHS = [
  "/my-account",
  "/my-account/orders",
  "/my-account/subscriptions",
  "/my-account/addresses",
  "/my-account/addresses/billing",
  "/my-account/addresses/shipping",
  "/my-account/payment-methods",
  "/my-account/payment-methods/add",
  "/my-account/account-details",
  "/cart",
  "/checkout",
  "/movie-que",
] as const;

export function safeAccountPath(value: unknown): string {
  if (typeof value !== "string") return "/my-account";
  const path = value.split("?")[0] ?? "";
  if (ACCOUNT_PATHS.includes(path as (typeof ACCOUNT_PATHS)[number])) return path;
  if (/^\/product\/[a-z0-9-]+$/.test(path)) return path;
  return "/my-account";
}

export function withPlan(path: string, plan: string | null | undefined): string {
  const slug = planBySlug(plan)?.slug;
  if (!slug) return path;
  const join = path.includes("?") ? "&" : "?";
  return `${path}${join}plan=${slug}`;
}
