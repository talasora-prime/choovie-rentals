// What the plan pages need to know about the visitor. Read only. Amounts and dates come from the functions that charge.
import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { plans as planRows, subscriptions } from "@/db/schema";
import { getSessionMember, type SessionMember } from "@/lib/account/member";
import { monthIsOver, nextMonth } from "@/lib/account/period";
import { readUnpaidMonth, type UnpaidMonth } from "@/lib/account/renewal";
import { now } from "@/lib/clock";
import { checkTypedCode, firstMonthCents, type Discount } from "@/lib/payments/discounts";
import { planBySlug, type Plan } from "@/lib/plans";
import { readLiveSubscription, type LiveSubscription } from "@/lib/rentals/state";

export type Visitor = {
  member: SessionMember | null;
  /** The plan they have now, also when paused or ending. */
  live: LiveSubscription | null;
  /** The last monthly payment failed, and the plan waits for it. */
  unpaid: UnpaidMonth | null;
  /** Their last plan, when it is over. */
  ended: { plan: Plan; at: Date | null } | null;
};

export async function readVisitor(): Promise<Visitor> {
  const member = await getSessionMember();
  return member ? { member, ...(await readPlanOf(member.id)) } : { member: null, live: null, unpaid: null, ended: null };
}

export async function readPlanOf(memberId: string): Promise<Omit<Visitor, "member">> {
  const live = await readLiveSubscription(memberId);
  // A cancelled plan is over with its month, also when the daily job has not come by yet.
  if (live && !(live.cancelAtPeriodEnd && monthIsOver(live))) return { live, unpaid: await readUnpaidMonth(memberId), ended: null };
  if (live) return { live: null, unpaid: null, ended: { plan: live.plan, at: live.periodEnd } };
  const [last] = await db()
    .select({ slug: planRows.slug, at: subscriptions.currentPeriodEnd })
    .from(subscriptions)
    .innerJoin(planRows, eq(subscriptions.planId, planRows.id))
    .where(and(eq(subscriptions.userId, memberId), eq(subscriptions.status, "cancelled")))
    .orderBy(desc(subscriptions.createdAt))
    .limit(1);
  const plan = planBySlug(last?.slug);
  return { live: null, unpaid: null, ended: plan ? { plan, at: last!.at && last!.at <= now() ? last!.at : null } : null };
}

export type Quote = {
  plan: Plan;
  discount: Discount | null;
  /** Why the code they gave does not count. */
  codeError: string | null;
  todayCents: number;
  monthlyCents: number;
  nextPayment: Date;
};

/** What starting this plan costs right now: the same functions startPlan charges with. */
export async function quotePlan(plan: Plan, code: string | null, memberId: string | null, headers: Headers): Promise<Quote> {
  const checked = code ? await checkTypedCode(code, memberId, headers) : null;
  const discount = checked?.ok ? checked.discount : null;
  return {
    plan,
    discount,
    codeError: checked && !checked.ok ? checked.error : null,
    todayCents: firstMonthCents(plan, discount),
    monthlyCents: plan.priceCents,
    nextPayment: nextMonth(now()),
  };
}

export type Query = Promise<Record<string, string | string[] | undefined>>;

/** One value from the address, never longer than a code or a slug can be. */
export function one(value: string | string[] | undefined): string | null {
  const text = (Array.isArray(value) ? value[0] : value)?.trim().slice(0, 60);
  return text || null;
}
