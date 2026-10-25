"use client";

import Link from "next/link";
import { useActionState } from "react";
import type { FormState } from "@/lib/account/form-state";
import { idleForm } from "@/lib/account/form-state";
import type { MemberPlanStatus } from "@/lib/account/plan-status";
import { dollars, plans, type Plan, type PlanSlug } from "@/lib/plans";
import { AccountIcon } from "./account-icon";
import { accountMotionClass } from "./ui";

function Feedback({ state, pending, pendingText }: { state: FormState; pending: boolean; pendingText: string }) {
  if (pending) {
    return (
      <p role="status" className="text-sm">
        {pendingText}
      </p>
    );
  }
  if (!state.message) return null;
  return (
    <p role={state.status === "error" ? "alert" : "status"} className="text-sm">
      {state.status === "error" ? `Error: ${state.message}` : state.message}
    </p>
  );
}

function benefits(plan: Plan) {
  return [
    `${plan.discsPerMonth} discs per month`,
    `${plan.atATime} discs must be ordered at one time`,
    `${plan.ordersPerMonth} orders per month`,
  ];
}

function BenefitList({ plan }: { plan: Plan }) {
  return (
    <div className="grid gap-3">
      <p className="text-xs font-semibold leading-5 text-muted">INCLUDES</p>
      <ul className="grid gap-3">
        {benefits(plan).map((benefit) => (
          <li key={benefit} className="flex items-center gap-2.5 text-sm font-medium leading-5 text-[#c1bece]">
            <AccountIcon name="check" className="size-4 shrink-0" />
            {benefit}
          </li>
        ))}
      </ul>
    </div>
  );
}

function PlanButton({
  plan,
  action,
  label,
}: {
  plan: PlanSlug;
  action: (state: FormState, formData: FormData) => Promise<FormState>;
  label: { short: string; full: string };
}) {
  const [state, formAction, pending] = useActionState(action, idleForm);
  return (
    <form action={formAction} className="grid gap-2">
      <input type="hidden" name="plan" value={plan} />
      <Feedback state={state} pending={pending} pendingText="Changing the plan…" />
      <button type="submit" className={`btn h-12 w-full justify-center rounded hover:brightness-110 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#ce9143] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-70 ${accountMotionClass}`} disabled={pending} aria-busy={pending}>
        <span className="md:hidden">{label.short}</span>
        <span className="hidden items-center gap-2 md:inline-flex">
          {label.full}
          <span aria-hidden="true">→</span>
        </span>
      </button>
    </form>
  );
}

function EmptySubscriptions() {
  return (
    <section className="grid min-w-0 gap-5">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-base font-semibold leading-6">Subscriptions</h2>
        <AccountIcon name="diamond" className="size-5" />
      </div>
      <div className="flex flex-wrap items-center gap-3.5 rounded-lg border border-[#302c42] bg-[#0d0a23] py-2 pr-2 pl-4">
        <p className="flex min-w-0 flex-1 items-center gap-3 text-sm font-medium">
          <AccountIcon name="bell" className="size-[18px] shrink-0" />
          You don&apos;t have an active subscription.
        </p>
        <Link href="/subscribe" className={`btn h-10 shrink-0 hover:brightness-110 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#ce9143] active:scale-[0.98] ${accountMotionClass}`}>
          Explore Plans
        </Link>
      </div>
      <div className="grid gap-2">
        <p className="text-base leading-[26px]">No Active Subscriptions</p>
        <p className="text-sm font-light leading-[23px] text-muted">Choose a disc plan to start building your Movie Queue.</p>
      </div>
      <Link href="/subscribe" className={`inline-flex h-11 items-center gap-2 rounded-sm text-sm font-medium text-gold hover:text-[#feba55] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#ce9143] ${accountMotionClass}`}>
        Browse Plans
        <AccountIcon name="arrow-right" />
      </Link>
    </section>
  );
}

export function SubscriptionsView({
  status,
  changeAction,
  pauseAction,
  cancelAction,
}: {
  status: MemberPlanStatus;
  changeAction: (state: FormState, formData: FormData) => Promise<FormState>;
  pauseAction: (state: FormState, formData: FormData) => Promise<FormState>;
  cancelAction: (state: FormState, formData: FormData) => Promise<FormState>;
}) {
  const subscription = status.subscription;
  if (!subscription) {
    return (
      <div className="grid gap-4">
        <EmptySubscriptions />
        {status.selectedPlan ? (
          <p className="text-sm leading-[23px] text-muted">
            Selected plan: {status.selectedPlan.name} ({dollars(status.selectedPlan.priceCents)}/month).
          </p>
        ) : null}
      </div>
    );
  }

  const ordered = [...plans].sort((left, right) => left.priceCents - right.priceCents);
  const index = ordered.findIndex((plan) => plan.slug === subscription.plan.slug);
  const downgrade = index > 0 ? ordered[index - 1] : null;
  const upgrade = index >= 0 && index < ordered.length - 1 ? ordered[index + 1] : null;
  const others = plans.filter((plan) => plan.slug !== subscription.plan.slug).sort((left, right) => right.priceCents - left.priceCents);
  const statusLabel = subscription.status === "active" ? "Active" : subscription.status === "paused" ? "Paused" : "Cancelled";

  return (
    <div className="grid min-w-0 gap-5">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-base font-semibold leading-6">Subscriptions</h2>
        <AccountIcon name="diamond" className="size-5" />
      </div>
      <article className="overflow-hidden rounded-lg border border-gold bg-[#0d092d]">
        <p className="bg-[rgba(206,145,67,0.49)] px-4 py-0.5 text-[10px] font-bold leading-5 text-white">Current Subscription</p>
        <h3 className="px-5 pt-4 text-[22px] font-semibold leading-6 sm:px-6">{subscription.plan.name}</h3>
        <div className="mt-4 h-px bg-[#302c42]" />
        <div className="px-5 py-4 sm:px-6">
          <BenefitList plan={subscription.plan} />
        </div>
        <Link href="#available-subscriptions" className="btn h-11 w-full justify-center rounded-none">
          Change Plan
        </Link>
      </article>
      <div className="grid gap-3">
        <p className="text-sm font-medium text-gold">{statusLabel}</p>
        <p className="text-sm font-medium">{dollars(subscription.plan.priceCents)} / month</p>
        <div className="grid grid-cols-2 gap-3 lg:flex lg:flex-wrap">
          {upgrade ? <NeighborButton plan={upgrade.slug} label="Upgrade" action={changeAction} /> : null}
          {downgrade ? <NeighborButton plan={downgrade.slug} label="Downgrade" action={changeAction} /> : null}
          <SimpleButton action={pauseAction} label={subscription.status === "paused" ? "Paused" : "Pause"} pendingText="Pausing the plan…" disabled={subscription.status === "paused"} />
          <SimpleButton action={cancelAction} label="Cancel subscription" pendingText="Cancelling the plan…" wide />
        </div>
      </div>
      <h2 id="available-subscriptions" className="text-base font-semibold leading-6">
        Available subscriptions
      </h2>
      <div className="grid gap-6 md:grid-cols-2">
        {others.map((plan) => (
          <article key={plan.slug} className="grid content-start gap-6 rounded-lg border border-[#302c42] bg-[#070524] p-7 sm:p-8">
            <div className="grid gap-4">
              <h3 className="text-[13px] font-semibold leading-6">{plan.name}</h3>
              <p className="flex items-baseline gap-1.5">
                <span className="text-[2.25rem] font-bold leading-none text-gold">{dollars(plan.priceCents)}</span>
                <span className="text-[11px] font-light text-muted">/ month</span>
              </p>
            </div>
            <div className="h-px bg-[#302c42]" />
            <BenefitList plan={plan} />
            <PlanButton plan={plan.slug} action={changeAction} label={{ short: "Choose plan", full: "Get This Plan" }} />
          </article>
        ))}
      </div>
    </div>
  );
}

function NeighborButton({
  plan,
  label,
  action,
}: {
  plan: PlanSlug;
  label: string;
  action: (state: FormState, formData: FormData) => Promise<FormState>;
}) {
  const [state, formAction, pending] = useActionState(action, idleForm);
  return (
    <form action={formAction} className="grid gap-2">
      <input type="hidden" name="plan" value={plan} />
      <button type="submit" className={`h-11 w-full rounded-lg border border-white/15 bg-[#03002b] px-4 text-sm font-medium text-gold hover:border-[#ce9143] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#ce9143] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-70 lg:min-w-40 lg:w-auto lg:px-6 ${accountMotionClass}`} disabled={pending} aria-busy={pending}>
        {pending ? "Changing the plan…" : label}
      </button>
      <Feedback state={state} pending={false} pendingText="" />
    </form>
  );
}

function SimpleButton({
  action,
  label,
  pendingText,
  disabled,
  wide,
}: {
  action: (state: FormState, formData: FormData) => Promise<FormState>;
  label: string;
  pendingText: string;
  disabled?: boolean;
  wide?: boolean;
}) {
  const [state, formAction, pending] = useActionState(action, idleForm);
  return (
    <form action={formAction} className="grid gap-2">
      <button
        type="submit"
        className={`h-11 w-full rounded-lg border border-white/15 bg-[#03002b] px-4 text-sm font-medium text-gold hover:border-[#ce9143] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#ce9143] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-70 lg:w-auto lg:px-6 ${accountMotionClass} ${wide ? "lg:min-w-[12.5rem]" : "lg:min-w-40"}`}
        disabled={disabled || pending}
        aria-busy={pending}
      >
        {pending ? pendingText : label}
      </button>
      <Feedback state={state} pending={false} pendingText="" />
    </form>
  );
}
