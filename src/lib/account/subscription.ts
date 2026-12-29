// Starting and changing a plan. We keep the months ourselves: a plan is a row with a period, paid through payFor.
// Every change happens under the member lock, so a double click changes a plan once.
import { count, eq } from "drizzle-orm";
import { db, type DbOrTx, type Tx } from "@/db";
import { plans as planRows, subscriptions, users } from "@/db/schema";
import { now } from "@/lib/clock";
import { queueEmail } from "@/lib/outbox";
import { gatewayName, NO_ANSWER, NoAnswer, payFor, type Charge, type Refused } from "@/lib/payments";
import { UNAVAILABLE } from "@/lib/payments/mode";
import { refuseTypedCard, tryToKeepCard } from "@/lib/payments/cards";
import { checkDiscount, firstMonthCents, redeemDiscount } from "@/lib/payments/discounts";
import { dollars, planBySlug, type Plan } from "@/lib/plans";
import { lockMember } from "@/lib/rentals/lock";
import { readLiveSubscription, type LiveSubscription } from "@/lib/rentals/state";
import type { EmailKind } from "@/lib/rentals/types";
import { monthIsOver, nextMonth } from "./period";
import { applyRenewal, findUnpaidMonth } from "./renewal";

export { monthIsOver, nextMonth };

export type PlanResult =
  | { ok: true; message: string }
  | { ok: false; error: string; reason?: Refused["reason"]; /** For the bank's confirmation in the browser. */ clientSecret?: string };

/** Thrown inside a transaction to undo it. The message is for the member. */
export class PlanError extends Error {}

/** Start a plan. The browser sends a plan name and perhaps a code; every amount comes from here. `token`: a card typed in for this payment. */
export async function startPlan(memberId: string, planSlug: unknown, code: string | null, token: string | null = null): Promise<PlanResult> {
  const plan = planBySlug(planSlug);
  if (!plan) return no("Choose one of the three plans.");
  return attempt(async () => {
    // Counted before the look for a running plan. The other way around, a plan that a double click starts in between would be counted, and this click would pay with a new key.
    const [plansBefore] = await db().select({ n: count() }).from(subscriptions).where(eq(subscriptions.userId, memberId));
    const live = await livePlan(db(), memberId);
    if (live) return live.plan.slug === plan.slug ? yes(`${plan.name} is active.`) : no(`You are on ${live.plan.name}. Change your plan in My Account.`);
    const checked = code ? await checkDiscount(code, memberId) : null;
    if (checked && !checked.ok) return no(checked.error);
    const amountCents = firstMonthCents(plan, checked?.discount ?? null);
    return payForPlan({
      memberId,
      amountCents,
      description: `${plan.name}, first month`,
      idempotencyKey: `plan:start:${memberId}:${plansBefore!.n}:${plan.slug}:${amountCents}`,
      details: { action: "start", plan: plan.slug, code: checked?.discount.code ?? "" },
    }, `${plan.name} is active.`, token);
  });
}

/** The full new price now. A new month starts, and orders count from this moment. */
export async function changePlan(memberId: string, planSlug: unknown, token: string | null = null): Promise<PlanResult> {
  const plan = planBySlug(planSlug);
  if (!plan) return no("Choose one of the three plans.");
  return attempt(async () => {
    const live = await livePlan(db(), memberId);
    if (!live) return no("You have no plan right now.");
    if (live.plan.slug === plan.slug) return yes(`You are on ${plan.name}.`);
    return payForPlan(newMonth(memberId, live, plan, `Change to ${plan.name}`), `You are on ${plan.name} now. Your new month started today.`, token);
  });
}

/**
 * Within the paid month a pause costs nothing to end. After it, the next month is paid and starts now. `shownCents` is what the
 * page said: the month can end while the page is open, and then the member sees the price first.
 */
export async function resumePlan(memberId: string, shownCents: number): Promise<PlanResult> {
  return attempt(async () => {
    const live = await livePlan(db(), memberId);
    const costs = Boolean(live && monthIsOver(live) && (live.status === "paused" || (await findUnpaidMonth(memberId))));
    if (costs && !(shownCents >= live!.plan.priceCents)) {
      return no(`Your paid month is over, so going on costs ${dollars(live!.plan.priceCents)} for a new month. Reload this page to see it, then decide.`);
    }
    if (live?.status === "paused" && monthIsOver(live)) {
      return payForPlan(newMonth(memberId, live, live.plan, `${live.plan.name}, new month`), "Your plan is active again. A new month started today.");
    }
    if (live?.status === "active" && (await findUnpaidMonth(memberId))) return payUnpaid(memberId);
    return changeRow(memberId, () => ({ status: "active" }), "Your plan is active again.");
  });
}

/** Pay a month whose renewal failed. It uses the key of the last try, so the daily job can't take it a second time. */
export async function payUnpaidMonth(memberId: string): Promise<PlanResult> {
  return attempt(() => payUnpaid(memberId));
}

async function payUnpaid(memberId: string): Promise<PlanResult> {
  const unpaid = await findUnpaidMonth(memberId);
  if (!unpaid) return yes("Your plan is paid.");
  const { charge, live } = unpaid;
  const result = await payFor(
    charge,
    async (tx) => {
      if (!(await applyRenewal(tx, memberId, charge.idempotencyKey))) throw new PlanError("Your plan just changed. Check it before you pay.");
    },
    { present: true },
  );
  return result.ok ? yes(`Your ${live.plan.name} month is paid.`) : result;
}

export async function pausePlan(memberId: string): Promise<PlanResult> {
  return attempt(() => changeRow(memberId, () => ({ status: "paused" }), "Your plan is paused. You keep your queue."));
}

/** Ends with the paid month. Until then nothing changes, and it can be undone. */
export async function cancelPlan(memberId: string): Promise<PlanResult> {
  return attempt(() =>
    changeRow(
      memberId,
      async (live, tx) => {
        if (!live.cancelAtPeriodEnd) await planEmail(tx, "subscription_ending", memberId, live.plan, 0, live.periodEnd ?? now(), live.id);
        return monthIsOver(live) ? { cancelAtPeriodEnd: true, status: "cancelled" } : { cancelAtPeriodEnd: true };
      },
      "Your plan ends with the month you paid for.",
    ),
  );
}

export async function keepPlan(memberId: string): Promise<PlanResult> {
  return attempt(() => changeRow(memberId, () => ({ cancelAtPeriodEnd: false }), "Your plan goes on."));
}

type PlanCharge = Omit<Charge, "purpose"> & { details: Record<string, string> };

function newMonth(memberId: string, live: LiveSubscription, plan: Plan, description: string): PlanCharge {
  return {
    memberId,
    amountCents: plan.priceCents,
    description,
    idempotencyKey: `plan:month:${live.id}:${plan.slug}:${periodKey(live)}`,
    details: { action: "month", plan: plan.slug, subscription: live.id, from: periodKey(live) },
  };
}

const periodKey = (live: LiveSubscription) => live.periodStart?.toISOString() ?? "first";

async function payForPlan(charge: PlanCharge, done: string, token: string | null = null): Promise<PlanResult> {
  if (gatewayName() === "off") return { ok: false, error: UNAVAILABLE, reason: "no_answer" }; // Also no free month.
  const { finishOtherPlanPayments } = await import("@/lib/payments/open");
  if (await finishOtherPlanPayments(charge.memberId, charge.idempotencyKey)) {
    return no("An earlier payment just went through, so your plan has changed. Check it before you change it again.");
  }
  const { memberId, amountCents, details } = charge;
  const apply = (tx: Tx, paid: boolean) => applyPaidPlan(tx, memberId, details, amountCents, paid);
  // A code for a free month: nothing to pay, so no payment.
  if (amountCents === 0) {
    await db().transaction(async (tx) => {
      await lockMember(tx, memberId);
      await apply(tx, false);
    });
    return yes(done);
  }
  const refused = token === null ? null : await refuseTypedCard(memberId, token);
  if (refused) return no(refused);
  const result = await payFor({ ...charge, purpose: "subscription" }, apply, { present: true, token });
  if (!result.ok) return result;
  await tryToKeepCard(memberId, result.reference);
  return yes(done);
}

/** What a plan payment buys. Runs in the payment's transaction, now or when an interrupted payment is finished later. */
export async function applyPaidPlan(tx: Tx, memberId: string, details: Record<string, string>, amountCents: number, paid: boolean): Promise<void> {
  const plan = planBySlug(details.plan);
  if (!plan) throw new PlanError("This plan doesn't exist.");
  const live = await livePlan(tx, memberId);
  const start = now();
  const period = { currentPeriodStart: start, currentPeriodEnd: nextMonth(start), ordersCountedFrom: start };
  const planId = await planRowId(tx, plan);
  const gateway = gatewayName();
  if (gateway === "off") throw new NoAnswer();

  if (details.action === "start") {
    if (live) throw new PlanError(`You are on ${live.plan.name} already.`);
    // Codes were checked before paying. Only a payment that was already taken keeps a code that ran out since.
    if (details.code && !(await useCode(tx, details.code, memberId)) && !paid) throw new PlanError("That code isn't valid anymore. Go on without it.");
    const [row] = await tx.insert(subscriptions).values({ userId: memberId, planId, gateway, createdAt: start, ...period }).returning({ id: subscriptions.id });
    return planEmail(tx, "subscription_started", memberId, plan, amountCents, period.currentPeriodEnd, row!.id);
  }
  if (!live || live.id !== details.subscription) throw new PlanError("You have no plan right now.");
  // Two tabs, or the daily job, may have started a new month while this one waited for its turn.
  if (periodKey(live) !== details.from) throw new PlanError("Your plan just changed. Check it before you change it again.");
  await tx.update(subscriptions).set({ planId, gateway, status: "active", cancelAtPeriodEnd: false, ...period }).where(eq(subscriptions.id, live.id));
  await planEmail(tx, live.plan.slug === plan.slug ? "subscription_started" : "subscription_changed", memberId, plan, amountCents, period.currentPeriodEnd, live.id);
}

async function useCode(tx: Tx, code: string, memberId: string): Promise<boolean> {
  const checked = await checkDiscount(code, memberId, tx);
  return checked.ok && redeemDiscount(tx, checked.discount, memberId);
}

/** The live plan. A cancelled one whose month is over has ended, also when the daily job has not come by yet. */
async function livePlan(reader: DbOrTx, memberId: string): Promise<LiveSubscription | null> {
  const live = await readLiveSubscription(memberId, reader);
  if (!live?.cancelAtPeriodEnd || !monthIsOver(live)) return live;
  await reader.update(subscriptions).set({ status: "cancelled" }).where(eq(subscriptions.id, live.id));
  return null;
}

async function planRowId(tx: Tx, plan: Plan): Promise<string> {
  const { slug, name, priceCents, discsPerMonth, atATime, ordersPerMonth, popular = false } = plan;
  await tx.insert(planRows).values({ slug, name, priceCents, discsPerMonth, atATime, ordersPerMonth, popular }).onConflictDoNothing({ target: planRows.slug });
  const [found] = await tx.select({ id: planRows.id }).from(planRows).where(eq(planRows.slug, slug)).limit(1);
  return found!.id;
}

async function planEmail(tx: Tx, kind: Extract<EmailKind, `subscription_${string}`>, memberId: string, plan: Plan, amountCents: number, periodEnd: Date, subscriptionId: string): Promise<void> {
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

type RowChange = Partial<typeof subscriptions.$inferInsert>;

/** A change that costs nothing. */
async function changeRow(memberId: string, change: (live: LiveSubscription, tx: Tx) => RowChange | Promise<RowChange>, done: string): Promise<PlanResult> {
  return db().transaction(async (tx) => {
    await lockMember(tx, memberId);
    const live = await livePlan(tx, memberId);
    if (!live) return no("You have no plan right now.");
    await tx.update(subscriptions).set(await change(live, tx)).where(eq(subscriptions.id, live.id));
    return yes(done);
  });
}

const yes = (message: string): PlanResult => ({ ok: true, message });
const no = (error: string): PlanResult => ({ ok: false, error });

async function attempt(work: () => Promise<PlanResult>): Promise<PlanResult> {
  try {
    return await work();
  } catch (error) {
    if (error instanceof PlanError) return no(error.message);
    if (error instanceof NoAnswer) return { ok: false, error: NO_ANSWER, reason: "no_answer" };
    throw error;
  }
}
