// Starting and changing a plan. A plan runs on Stripe (test mode) or on the preview gateway, which records payments
// and moves no money. Every change happens under the member lock, so a double click changes a plan once.
import { and, eq } from "drizzle-orm";
import { db, type Tx } from "@/db";
import { plans as planRows, subscriptions, users } from "@/db/schema";
import { now } from "@/lib/clock";
import { appUrl } from "@/lib/email";
import { queueEmail } from "@/lib/outbox";
import { chargeMember, gatewayName } from "@/lib/payments";
import { checkDiscount, firstMonthCents, redeemDiscount } from "@/lib/payments/discounts";
import { planBySlug, type Plan } from "@/lib/plans";
import { lockMember } from "@/lib/rentals/lock";
import { readLiveSubscription, type LiveSubscription } from "@/lib/rentals/state";
import type { EmailKind } from "@/lib/rentals/types";
import { stripePlans, type Period } from "./stripe-plans";

export type PlanResult = { ok: true; message: string } | { ok: false; error: string };
export type StartResult = { ok: true; /** Stripe's payment page, or null when the plan runs already. */ payAt: string | null } | { ok: false; error: string };

/** Thrown inside a transaction, so a refused payment leaves nothing behind. */
class PlanError extends Error {}

/** The same day next month, or that month's last day. */
export function nextMonth(from: Date): Date {
  const next = new Date(from);
  next.setUTCMonth(next.getUTCMonth() + 1);
  if (next.getUTCDate() !== from.getUTCDate()) next.setUTCDate(0);
  return next;
}

export async function planRowId(tx: Tx, plan: Plan): Promise<string> {
  const { slug, name, priceCents, discsPerMonth, atATime, ordersPerMonth, popular = false } = plan;
  const row = { slug, name, priceCents, discsPerMonth, atATime, ordersPerMonth, popular };
  await tx.insert(planRows).values(row).onConflictDoNothing({ target: planRows.slug });
  const [found] = await tx.select({ id: planRows.id }).from(planRows).where(eq(planRows.slug, slug)).limit(1);
  return found!.id;
}

export async function planEmail(tx: Tx, kind: Extract<EmailKind, `subscription_${string}`>, memberId: string, plan: Plan, amountCents: number, periodEnd: Date, subscriptionId: string) {
  const [member] = await tx.select({ email: users.email }).from(users).where(eq(users.id, memberId)).limit(1);
  await queueEmail(tx, {
    kind,
    to: member!.email,
    memberId,
    dedupeKey: `${kind}:${subscriptionId}:${plan.slug}:${periodEnd.toISOString()}`,
    data: { planName: plan.name, amountCents, periodEnd: periodEnd.toISOString() },
    at: now(),
  });
}

/** A plan that was cancelled and whose month is over ends here too, when the nightly job has not come by yet. */
export async function liveSubscription(tx: Tx, memberId: string): Promise<LiveSubscription | null> {
  const live = await readLiveSubscription(memberId, tx);
  if (!live?.cancelAtPeriodEnd || !live.periodEnd || live.periodEnd > now()) return live;
  await tx.update(subscriptions).set({ status: "cancelled" }).where(eq(subscriptions.id, live.id));
  return null;
}

/** Start a plan. The browser sends a plan name and perhaps a code; every amount comes from here. */
export async function startPlan(memberId: string, planSlug: unknown, code: string | null): Promise<StartResult> {
  const plan = planBySlug(planSlug);
  if (!plan) return { ok: false, error: "Choose one of the three plans." };
  return attempt(memberId, async (tx) => {
    const live = await liveSubscription(tx, memberId);
    if (live) {
      if (live.plan.slug === plan.slug) return { ok: true, payAt: null };
      throw new PlanError(`You are on ${live.plan.name}. Change your plan in My Account.`);
    }
    const checked = code ? await checkDiscount(code, memberId, tx) : null;
    if (checked && !checked.ok) throw new PlanError(checked.error);
    const discount = checked?.discount ?? null;
    if (gatewayName() === "stripe") {
      return { ok: true, payAt: await stripePlans().startCheckout({ memberId, plan, discount, site: appUrl() ?? "" }) };
    }

    const amountCents = firstMonthCents(plan, discount);
    if (discount && !(await redeemDiscount(tx, discount, memberId))) throw new PlanError("That code isn't valid anymore. Go on without it.");
    const start = now();
    const period = { start, end: nextMonth(start) };
    const [row] = await tx
      .insert(subscriptions)
      .values({ userId: memberId, planId: await planRowId(tx, plan), gateway: "preview", currentPeriodStart: start, currentPeriodEnd: period.end, ordersCountedFrom: start, createdAt: start })
      .returning({ id: subscriptions.id });
    await pay(tx, memberId, amountCents, `${plan.name}, first month`, `start:${row!.id}`);
    await planEmail(tx, "subscription_started", memberId, plan, amountCents, period.end, row!.id);
    return { ok: true, payAt: null };
  });
}

/** The full new price now. A new month starts, and orders count from this moment. */
export async function changePlan(memberId: string, planSlug: unknown): Promise<PlanResult> {
  const plan = planBySlug(planSlug);
  if (!plan) return { ok: false, error: "Choose one of the three plans." };
  return changeLive(memberId, async (tx, live) => {
    if (live.plan.slug === plan.slug) throw new PlanError(`You are already on ${plan.name}.`);
    const period = await startMonth(tx, memberId, live, plan, `Change to ${plan.name}`);
    await planEmail(tx, "subscription_changed", memberId, plan, plan.priceCents, period.end, live.id);
    return `You are on ${plan.name} now. Your new month started today.`;
  });
}

export async function pausePlan(memberId: string): Promise<PlanResult> {
  return changeLive(memberId, async (tx, live) => {
    if (live.status === "paused") return "Your plan is paused.";
    const stripeId = await stripeIdOf(tx, live);
    if (stripeId) await stripePlans().setPaused(stripeId, true);
    await tx.update(subscriptions).set({ status: "paused" }).where(eq(subscriptions.id, live.id));
    return "Your plan is paused. You keep your queue.";
  });
}

/** Within the paid month a pause costs nothing to end. After it, the next month is paid and starts now. */
export async function resumePlan(memberId: string): Promise<PlanResult> {
  return changeLive(memberId, async (tx, live) => {
    if (live.status === "active") return "Your plan is active.";
    if (monthIsOver(live)) {
      const period = await startMonth(tx, memberId, live, live.plan, `${live.plan.name}, new month`);
      await planEmail(tx, "subscription_started", memberId, live.plan, live.plan.priceCents, period.end, live.id);
      return "Your plan is active again. A new month started today.";
    }
    const stripeId = await stripeIdOf(tx, live);
    if (stripeId) await stripePlans().setPaused(stripeId, false);
    await tx.update(subscriptions).set({ status: "active" }).where(eq(subscriptions.id, live.id));
    return "Your plan is active again.";
  });
}

/** Ends with the paid month. Until then nothing changes, and it can be undone. */
export async function cancelPlan(memberId: string): Promise<PlanResult> {
  return changeLive(memberId, async (tx, live) => {
    const end = live.periodEnd ?? now();
    if (live.cancelAtPeriodEnd) return "Your plan ends with this month.";
    const stripeId = await stripeIdOf(tx, live);
    const over = monthIsOver(live);
    if (stripeId) await (over ? stripePlans().cancelNow(stripeId) : stripePlans().setCancelAtEnd(stripeId, true));
    await tx.update(subscriptions).set(over ? { status: "cancelled", cancelAtPeriodEnd: true } : { cancelAtPeriodEnd: true }).where(eq(subscriptions.id, live.id));
    await planEmail(tx, "subscription_ending", memberId, live.plan, 0, end, live.id);
    return over ? "Your plan has ended." : "Your plan ends with this month. You can use it until then.";
  });
}

export async function keepPlan(memberId: string): Promise<PlanResult> {
  return changeLive(memberId, async (tx, live) => {
    const stripeId = await stripeIdOf(tx, live);
    if (stripeId) await stripePlans().setCancelAtEnd(stripeId, false);
    await tx.update(subscriptions).set({ cancelAtPeriodEnd: false }).where(eq(subscriptions.id, live.id));
    return "Your plan goes on.";
  });
}

export const monthIsOver = (live: Pick<LiveSubscription, "periodEnd">) => Boolean(live.periodEnd && live.periodEnd <= now());

async function startMonth(tx: Tx, memberId: string, live: LiveSubscription, plan: Plan, description: string): Promise<Period> {
  const stripeId = await stripeIdOf(tx, live);
  let period: Period;
  if (stripeId) {
    try {
      period = await stripePlans().startNewMonth(stripeId, plan);
    } catch {
      throw new PlanError("The payment didn't go through, so nothing changed. Check your card under Payment methods.");
    }
  } else {
    const start = now();
    period = { start, end: nextMonth(start) };
    await pay(tx, memberId, plan.priceCents, description, `month:${live.id}:${plan.slug}:${live.periodStart?.toISOString() ?? "first"}`);
  }
  await tx
    .update(subscriptions)
    .set({ planId: await planRowId(tx, plan), status: "active", cancelAtPeriodEnd: false, currentPeriodStart: period.start, currentPeriodEnd: period.end, ordersCountedFrom: period.start })
    .where(eq(subscriptions.id, live.id));
  return period;
}

async function pay(tx: Tx, memberId: string, amountCents: number, description: string, idempotencyKey: string): Promise<void> {
  if (amountCents === 0) return;
  const paid = await chargeMember({ memberId, purpose: "subscription", amountCents, description, idempotencyKey }, tx);
  if (!paid.ok) throw new PlanError(paid.error);
}

async function stripeIdOf(tx: Tx, live: LiveSubscription): Promise<string | null> {
  if (live.gateway !== "stripe") return null;
  const [row] = await tx.select({ id: subscriptions.stripeSubscriptionId }).from(subscriptions).where(and(eq(subscriptions.id, live.id))).limit(1);
  if (!row?.id || gatewayName() !== "stripe") throw new PlanError("Payments are not connected right now, so your plan can't be changed. Nothing changed.");
  return row.id;
}

function changeLive(memberId: string, work: (tx: Tx, live: LiveSubscription) => Promise<string>): Promise<PlanResult> {
  return attempt(memberId, async (tx) => {
    const live = await liveSubscription(tx, memberId);
    if (!live) throw new PlanError("You have no plan right now.");
    return { ok: true, message: await work(tx, live) };
  });
}

async function attempt<T extends { ok: true }>(memberId: string, work: (tx: Tx) => Promise<T>): Promise<T | { ok: false; error: string }> {
  try {
    return await db().transaction(async (tx) => {
      await lockMember(tx, memberId);
      return work(tx);
    });
  } catch (error) {
    if (error instanceof PlanError) return { ok: false, error: error.message };
    throw error;
  }
}
