"use server";
// The sign-up steps. Every amount is worked out on the server; the browser only says which plan, which code and what it showed.
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { signOut } from "@/auth";
import { startHref } from "@/components/plans/words";
import { getSessionMember } from "@/lib/account/member";
import { changePlan, startPlan, type PlanResult } from "@/lib/account/subscription";
import { identifierError } from "@/lib/auth/identifiers";
import { logIn } from "@/lib/auth/login";
import { registerMember } from "@/lib/auth/users";
import { planBySlug } from "@/lib/plans";
import { quotePlan, readPlanOf } from "./read";

export type AccountState = { mode: "register" | "login"; email: string; error?: string; fields?: { email?: string; password?: string }; taken?: boolean };

function text(form: FormData, name: string): string {
  const value = form.get(name);
  return typeof value === "string" ? value : "";
}

/** Back to the same choice, now signed in. */
const next = (form: FormData) => startHref(planBySlug(text(form, "plan"))?.slug ?? "", text(form, "code").slice(0, 60));

export async function registerForPlan(_before: AccountState, form: FormData): Promise<AccountState> {
  const email = text(form, "email").trim();
  const password = text(form, "password");
  const made = await registerMember({ email, password }, await headers());
  if (!made.ok) {
    const state = { mode: "register" as const, email };
    return made.field === "email" || made.field === "password" ? { ...state, fields: { [made.field]: made.error }, taken: made.field === "email" && made.status === 409 } : { ...state, error: made.error };
  }
  const entered = await logIn({ identifier: email, password, remember: false });
  if (!entered.ok) return { mode: "login", email, error: "Your account is ready. Log in to go on." };
  redirect(next(form));
}

export async function logInForPlan(_before: AccountState, form: FormData): Promise<AccountState> {
  const email = text(form, "email").trim();
  const password = text(form, "password");
  const state = { mode: "login" as const, email };
  const fields = { ...(identifierError(email) ? { email: identifierError(email)! } : {}), ...(password ? {} : { password: "Enter your password." }) };
  if (Object.keys(fields).length) return { ...state, fields };
  const entered = await logIn({ identifier: email, password, remember: text(form, "remember") === "1" });
  if (!entered.ok) return { ...state, error: entered.error };
  redirect(next(form));
}

export async function useAnotherAccount(form: FormData): Promise<void> {
  await signOut({ redirect: false });
  redirect(next(form));
}

export type PayAnswer = PlanResult & { /** The amount on the page is out of date. */ reload?: boolean };

/** Pay the first month and start. Sending it twice pays once: startPlan answers "active" for a plan that runs. */
export async function payAndStart(planSlug: string, code: string | null, shownCents: number): Promise<PayAnswer> {
  const member = await getSessionMember();
  if (!member) return { ok: false, error: "Log in to continue.", reload: true };
  const plan = planBySlug(planSlug);
  if (!plan) return { ok: false, error: "Choose one of the three plans." };
  const { live } = await readPlanOf(member.id);
  if (!live) {
    const quote = await quotePlan(plan, code, member.id);
    if (quote.codeError) return { ok: false, error: quote.codeError, reload: true };
    if (quote.todayCents !== shownCents) return { ok: false, error: "The price changed while this page was open. Check the new amount, then pay.", reload: true };
  }
  return startPlan(member.id, plan.slug, code);
}

/** Pay the full price of another plan. A new month starts at once. */
export async function payAndChange(planSlug: string): Promise<PayAnswer> {
  const member = await getSessionMember();
  if (!member) return { ok: false, error: "Log in to continue.", reload: true };
  return changePlan(member.id, planSlug);
}
