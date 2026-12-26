import { getSessionMember } from "@/lib/account/member";
import { startPlan, type PlanResult } from "@/lib/account/subscription";
import { planBySlug } from "@/lib/plans";
import { quotePlan, readPlanOf } from "./read";

export type PayAnswer = PlanResult & { /** The amount on the page is out of date. */ reload?: boolean };

/** Pay the first month and start. Sending it twice pays once: startPlan answers "active" for a plan that runs. */
export async function payFirstMonth(headers: Headers, planSlug: string, code: string | null, shownCents: number, token: string | null): Promise<PayAnswer> {
  const member = await getSessionMember();
  if (!member) return { ok: false, error: "Log in to continue.", reload: true };
  const plan = planBySlug(planSlug);
  if (!plan) return { ok: false, error: "Choose one of the three plans." };
  const { live } = await readPlanOf(member.id);
  if (!live) {
    const quote = await quotePlan(plan, code, member.id, headers);
    if (quote.codeError) return { ok: false, error: quote.codeError, reload: true };
    if (quote.todayCents !== shownCents) return { ok: false, error: "The price changed while this page was open. Check the new amount, then pay.", reload: true };
  }
  return startPlan(member.id, plan.slug, code, token);
}
