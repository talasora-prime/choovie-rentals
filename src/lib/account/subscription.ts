import { and, desc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { plans as planTable, subscriptions, users } from "@/db/schema";
import { planBySlug, type Plan, type PlanSlug } from "@/lib/plans";
import { stripeNotConfiguredMessage } from "./stripe-billing";

const PRICE_FIELDS = ["price", "priceCents", "amount", "unitAmount", "unit_amount", "priceId", "stripePriceId"] as const;

export type MemberBilling = {
  configured: boolean;
  changePrice(input: { stripeSubscriptionId: string; priceId: string }): Promise<{ currentPeriodEnd: Date | null }>;
  pause(stripeSubscriptionId: string): Promise<{ currentPeriodEnd: Date | null }>;
  cancel(stripeSubscriptionId: string): Promise<{ currentPeriodEnd: Date | null }>;
};

export type PlanActionResult = { ok: true; message: string } | { ok: false; error: string };

type CurrentSubscription = {
  id: string;
  userId: string;
  status: "active" | "paused" | "cancelled";
  stripeSubscriptionId: string | null;
  planSlug: string;
};

function asRecord(body: unknown): Record<string, unknown> | null {
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  return body as Record<string, unknown>;
}

export function rejectBrowserPlanOverrides(body: Record<string, unknown>): string | null {
  if ("userId" in body || "memberId" in body) return "The member is taken from the session.";
  for (const field of PRICE_FIELDS) {
    if (field in body) return "A price sent by the browser is not accepted.";
  }
  return null;
}

export function contractStripePriceId(plan: Plan): string | null {
  const value = process.env[plan.stripePriceEnv ?? ""]?.trim() ?? "";
  if (!value.startsWith("price_")) return null;
  return value;
}

async function planRowId(slug: PlanSlug): Promise<string> {
  const plan = planBySlug(slug);
  if (!plan) throw new Error("That plan is not available.");
  const [existing] = await db().select({ id: planTable.id }).from(planTable).where(eq(planTable.slug, slug)).limit(1);
  if (existing) return existing.id;
  const [created] = await db()
    .insert(planTable)
    .values({
      slug: plan.slug,
      name: plan.name,
      priceCents: plan.priceCents,
      discsPerMonth: plan.discsPerMonth,
      atATime: plan.atATime,
      ordersPerMonth: plan.ordersPerMonth,
      popular: plan.popular ?? false,
    })
    .returning({ id: planTable.id });
  return created.id;
}

async function ownCurrentSubscription(memberId: string): Promise<CurrentSubscription | null> {
  const rows = await db()
    .select({
      id: subscriptions.id,
      userId: subscriptions.userId,
      status: subscriptions.status,
      stripeSubscriptionId: subscriptions.stripeSubscriptionId,
      planSlug: planTable.slug,
    })
    .from(subscriptions)
    .innerJoin(planTable, eq(subscriptions.planId, planTable.id))
    .where(and(eq(subscriptions.userId, memberId), inArray(subscriptions.status, ["active", "paused"])))
    .orderBy(desc(subscriptions.currentPeriodEnd));
  return rows[0] ?? null;
}

async function writeSubscription(
  memberId: string,
  subscriptionId: string,
  values: { planId?: string; status: "active" | "paused" | "cancelled"; currentPeriodEnd: Date | null },
): Promise<void> {
  await db()
    .update(subscriptions)
    .set(values)
    .where(and(eq(subscriptions.id, subscriptionId), eq(subscriptions.userId, memberId)));
}

function billingGate(row: CurrentSubscription, billing: MemberBilling): PlanActionResult | null {
  if (!row.stripeSubscriptionId || !billing.configured) {
    return { ok: false, error: stripeNotConfiguredMessage() };
  }
  return null;
}

export async function changeMemberPlan(memberId: string, body: unknown, billing: MemberBilling): Promise<PlanActionResult> {
  const record = asRecord(body);
  if (!record) return { ok: false, error: "Choose a plan." };
  const rejected = rejectBrowserPlanOverrides(record);
  if (rejected) return { ok: false, error: rejected };
  const plan = planBySlug(record.plan);
  if (!plan) return { ok: false, error: "That plan is not available." };
  const current = await ownCurrentSubscription(memberId);
  if (!current) return { ok: false, error: "There is no current plan to change." };
  const blocked = billingGate(current, billing);
  if (blocked) return blocked;
  const priceId = contractStripePriceId(plan);
  if (!priceId) return { ok: false, error: "The Stripe price for this plan is not configured. The external call did not run." };
  try {
    const updated = await billing.changePrice({ stripeSubscriptionId: current.stripeSubscriptionId!, priceId });
    await writeSubscription(memberId, current.id, {
      planId: await planRowId(plan.slug),
      status: "active",
      currentPeriodEnd: updated.currentPeriodEnd,
    });
  } catch {
    return { ok: false, error: "The plan change did not complete." };
  }
  return { ok: true, message: `Your plan is now ${plan.name}.` };
}

export async function pauseMemberPlan(memberId: string, body: unknown, billing: MemberBilling): Promise<PlanActionResult> {
  const record = asRecord(body) ?? {};
  const rejected = rejectBrowserPlanOverrides(record);
  if (rejected) return { ok: false, error: rejected };
  const current = await ownCurrentSubscription(memberId);
  if (!current) return { ok: false, error: "There is no current plan to pause." };
  const blocked = billingGate(current, billing);
  if (blocked) return blocked;
  try {
    const updated = await billing.pause(current.stripeSubscriptionId!);
    await writeSubscription(memberId, current.id, { status: "paused", currentPeriodEnd: updated.currentPeriodEnd });
  } catch {
    return { ok: false, error: "The plan pause did not complete." };
  }
  return { ok: true, message: "Your plan is paused." };
}

export async function cancelMemberPlan(memberId: string, body: unknown, billing: MemberBilling): Promise<PlanActionResult> {
  const record = asRecord(body) ?? {};
  const rejected = rejectBrowserPlanOverrides(record);
  if (rejected) return { ok: false, error: rejected };
  const current = await ownCurrentSubscription(memberId);
  if (!current) return { ok: false, error: "There is no current plan to cancel." };
  const blocked = billingGate(current, billing);
  if (blocked) return blocked;
  try {
    const updated = await billing.cancel(current.stripeSubscriptionId!);
    await writeSubscription(memberId, current.id, { status: "cancelled", currentPeriodEnd: updated.currentPeriodEnd });
  } catch {
    return { ok: false, error: "The plan cancellation did not complete." };
  }
  return { ok: true, message: "Your plan is cancelled at the end of the current period." };
}

/**
 * Record a subscription Kyle's checkout already created. The price is read from
 * src/lib/plans.ts. This function does not accept a browser price.
 */
export async function attachMemberSubscription(input: {
  memberId: string;
  planSlug: PlanSlug;
  stripeCustomerId: string;
  stripeSubscriptionId: string;
  status?: "active" | "paused" | "cancelled";
  currentPeriodEnd?: Date | null;
}): Promise<{ subscriptionId: string }> {
  const plan = planBySlug(input.planSlug);
  if (!plan) throw new Error("That plan is not available.");
  if (!input.stripeSubscriptionId.startsWith("sub_")) throw new Error("A Stripe subscription id is required.");
  if (!input.stripeCustomerId.startsWith("cus_")) throw new Error("A Stripe customer id is required.");
  const planId = await planRowId(plan.slug);
  await db().update(users).set({ stripeCustomerId: input.stripeCustomerId, selectedPlanSlug: plan.slug }).where(eq(users.id, input.memberId));
  const [row] = await db()
    .insert(subscriptions)
    .values({
      userId: input.memberId,
      planId,
      status: input.status ?? "active",
      stripeSubscriptionId: input.stripeSubscriptionId,
      currentPeriodEnd: input.currentPeriodEnd ?? null,
    })
    .returning({ id: subscriptions.id });
  return { subscriptionId: row.id };
}

export function slugForStripePrice(priceId: string | null): PlanSlug | null {
  if (!priceId) return null;
  const match = ["cinematic-gold", "masterpiece", "infinite"]
    .map((slug) => planBySlug(slug))
    .find((plan) => plan && contractStripePriceId(plan) === priceId);
  return match?.slug ?? null;
}

export async function applyStripeSubscriptionEvent(event: {
  type: string;
  data: { object: Record<string, unknown> };
}): Promise<{ updated: boolean }> {
  if (event.type === "checkout.session.completed" || event.type === "customer.subscription.created") {
    const object = event.data.object;
    const metadata = object.metadata as Record<string, unknown> | undefined;
    const memberId = typeof metadata?.memberId === "string" ? metadata.memberId : "";
    const plan = planBySlug(metadata?.plan);
    const stripeSubscriptionId = typeof object.subscription === "string" ? object.subscription : typeof object.id === "string" && object.id.startsWith("sub_") ? object.id : "";
    const stripeCustomerId = typeof object.customer === "string" ? object.customer : "";
    if (!memberId || !plan || !stripeSubscriptionId || !stripeCustomerId) return { updated: false };
    await attachMemberSubscription({ memberId, planSlug: plan.slug, stripeCustomerId, stripeSubscriptionId, status: "active" });
    return { updated: true };
  }
  const object = event.data.object;
  const stripeSubscriptionId = typeof object.id === "string" ? object.id : "";
  if (!stripeSubscriptionId) return { updated: false };
  const [row] = await db()
    .select({ id: subscriptions.id, userId: subscriptions.userId, planId: subscriptions.planId })
    .from(subscriptions)
    .where(eq(subscriptions.stripeSubscriptionId, stripeSubscriptionId))
    .limit(1);
  if (!row) return { updated: false };

  const stripeStatus = typeof object.status === "string" ? object.status : "";
  const paused = Boolean(object.pause_collection);
  const cancelAtPeriodEnd = object.cancel_at_period_end === true;
  // The account stores active, paused, or cancelled only. past_due, incomplete, and
  // trialing stay active. cancel_at_period_end is stored as cancelled immediately.
  // A failed invoice does not change this row; access after nonpayment is undecided.
  let status: "active" | "paused" | "cancelled" = "active";
  if (event.type === "customer.subscription.deleted" || stripeStatus === "canceled" || stripeStatus === "unpaid" || stripeStatus === "incomplete_expired" || cancelAtPeriodEnd) {
    status = "cancelled";
  } else if (paused || stripeStatus === "paused") {
    status = "paused";
  }

  const items = object.items as { data?: { price?: { id?: string }; current_period_end?: number }[] } | undefined;
  const first = items?.data?.[0];
  const slug = slugForStripePrice(first?.price?.id ?? null);
  const seconds = first?.current_period_end;
  await db()
    .update(subscriptions)
    .set({
      status,
      planId: slug ? await planRowId(slug) : row.planId,
      currentPeriodEnd: typeof seconds === "number" ? new Date(seconds * 1000) : undefined,
    })
    .where(and(eq(subscriptions.id, row.id), eq(subscriptions.userId, row.userId)));
  return { updated: true };
}
