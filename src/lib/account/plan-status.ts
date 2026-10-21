import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { plans as planRows, subscriptions, users } from "@/db/schema";
import { planBySlug, type Plan } from "@/lib/plans";

export type MemberSubscriptionStatus = {
  status: "active" | "paused" | "cancelled";
  plan: Plan;
  currentPeriodEnd: string | null;
  stripeSubscriptionId: string | null;
};

export type MemberPlanStatus = {
  memberId: string;
  selectedPlan: Plan | null;
  subscription: MemberSubscriptionStatus | null;
};

/** Current plan and the limits in src/lib/plans.ts. Prices never come from the browser. */
export async function readMemberPlanStatus(memberId: string): Promise<MemberPlanStatus> {
  const [member] = await db()
    .select({ selectedPlanSlug: users.selectedPlanSlug })
    .from(users)
    .where(eq(users.id, memberId))
    .limit(1);
  const rows = await db()
    .select({
      status: subscriptions.status,
      slug: planRows.slug,
      currentPeriodEnd: subscriptions.currentPeriodEnd,
      stripeSubscriptionId: subscriptions.stripeSubscriptionId,
    })
    .from(subscriptions)
    .innerJoin(planRows, eq(subscriptions.planId, planRows.id))
    .where(eq(subscriptions.userId, memberId))
    .orderBy(desc(subscriptions.currentPeriodEnd));

  const current = rows.find((row) => row.status === "active" || row.status === "paused") ?? null;
  const plan = current ? planBySlug(current.slug) : null;
  return {
    memberId,
    selectedPlan: planBySlug(member?.selectedPlanSlug ?? null),
    subscription:
      current && plan
        ? {
            status: current.status,
            plan,
            currentPeriodEnd: current.currentPeriodEnd ? current.currentPeriodEnd.toISOString() : null,
            stripeSubscriptionId: current.stripeSubscriptionId,
          }
        : null,
  };
}
