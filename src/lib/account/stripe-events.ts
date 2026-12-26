// What Stripe tells us. The signature is checked by the route; amounts, plans and repeats are checked here.
import { and, eq } from "drizzle-orm";
import { db, type Tx } from "@/db";
import { discountCodes, paymentMethods, payments, stripeEvents, subscriptions, users } from "@/db/schema";
import { audit } from "@/lib/audit";
import { now } from "@/lib/clock";
import { redeemDiscount } from "@/lib/payments/discounts";
import { planOfLookupKey } from "@/lib/payments/stripe-prices";
import { planBySlug, type Plan } from "@/lib/plans";
import { lockMember } from "@/lib/rentals/lock";
import { readLiveSubscription } from "@/lib/rentals/state";
import { stripePlans, type Period, type SavedCard } from "./stripe-plans";
import { planEmail, planRowId } from "./subscription";

type Facts = Record<string, unknown>;
export type StripeEvent = { id: string; type: string; data: { object: Facts } };
export type EventResult = { updated: boolean; duplicate: boolean };

const text = (value: unknown) => (typeof value === "string" ? value : "");
/** Stripe sends an id, or the whole object when it was expanded. */
const idOf = (value: unknown) => text(value) || text((value as Facts | null)?.id);

/** Apply one signed event once. The event id and its changes are saved together, so a failure can be sent again. */
export async function receiveStripeEvent(event: StripeEvent): Promise<EventResult> {
  const object = event.data.object;
  const checkout = event.type === "checkout.session.completed" ? await readPaidCheckout(object) : null;
  let extra: string | null = null;
  const result = await db().transaction(async (tx) => {
    const first = await tx.insert(stripeEvents).values({ id: event.id, type: event.type }).onConflictDoNothing().returning({ id: stripeEvents.id });
    if (first.length === 0) return { updated: false, duplicate: true };
    let updated = false;
    if (checkout) {
      const started = await startFromCheckout(tx, checkout);
      extra = started === "second_plan" ? checkout.subscriptionId : null;
      updated = started === "started";
    } else if (event.type === "invoice.paid") updated = await applyPaidInvoice(tx, object);
    else if (event.type === "customer.subscription.updated" || event.type === "customer.subscription.deleted") updated = await applyPlanState(tx, event.type, object);
    return { updated, duplicate: false };
  });
  // Two payment pages were open and both were paid: the member keeps the first plan.
  if (extra) await stripePlans().cancelNow(extra);
  return result;
}

type PaidCheckout = { memberId: string; plan: Plan; code: string; paidCents: number; customerId: string; subscriptionId: string; invoiceId: string; period: Period; card: SavedCard | null };

/** Null for a checkout that is not ours, not paid, or paid with another amount than the one we asked for. */
async function readPaidCheckout(session: Facts): Promise<PaidCheckout | null> {
  const metadata = (session.metadata ?? {}) as Facts;
  const plan = planBySlug(metadata.plan);
  const memberId = text(metadata.memberId);
  const subscriptionId = idOf(session.subscription);
  const customerId = idOf(session.customer);
  if (session.mode !== "subscription" || session.payment_status !== "paid" || session.livemode === true || !plan || !memberId || !subscriptionId || !customerId) return null;
  const paidCents = Number(session.amount_total);
  if (session.currency !== "usd" || paidCents !== Number(metadata.expectedCents)) {
    await audit(db(), { actorId: null, action: "stripe.wrong_amount", entity: "user", entityId: memberId, data: { subscriptionId, paidCents, expected: text(metadata.expectedCents), currency: text(session.currency) } });
    return null;
  }
  const { period, card } = await stripePlans().readPlan(subscriptionId);
  return { memberId, plan, code: text(metadata.code), paidCents, customerId, subscriptionId, invoiceId: idOf(session.invoice), period, card };
}

async function startFromCheckout(tx: Tx, checkout: PaidCheckout): Promise<"started" | "known" | "second_plan"> {
  const { memberId, plan, period, subscriptionId } = checkout;
  await lockMember(tx, memberId);
  const [known] = await tx.select({ id: subscriptions.id }).from(subscriptions).where(eq(subscriptions.stripeSubscriptionId, subscriptionId)).limit(1);
  if (known) return "known";
  if (await readLiveSubscription(memberId, tx)) {
    await audit(tx, { actorId: null, action: "stripe.second_plan_cancelled", entity: "user", entityId: memberId, data: { subscriptionId, paidCents: checkout.paidCents } });
    return "second_plan";
  }
  await tx.update(users).set({ stripeCustomerId: checkout.customerId }).where(eq(users.id, memberId));
  const [row] = await tx
    .insert(subscriptions)
    .values({ userId: memberId, planId: await planRowId(tx, plan), gateway: "stripe", stripeSubscriptionId: subscriptionId, currentPeriodStart: period.start, currentPeriodEnd: period.end, ordersCountedFrom: period.start })
    .returning({ id: subscriptions.id });
  await savePayment(tx, memberId, checkout.paidCents, `${plan.name}, first month`, checkout.invoiceId || subscriptionId);
  if (checkout.code) {
    const [code] = await tx.select({ id: discountCodes.id }).from(discountCodes).where(eq(discountCodes.code, checkout.code)).limit(1);
    if (code) await redeemDiscount(tx, code, memberId);
  }
  if (checkout.card) await saveCard(tx, memberId, checkout.card);
  await planEmail(tx, "subscription_started", memberId, plan, checkout.paidCents, period.end, row!.id);
  return "started";
}

/** The member is back from Stripe's page. Asks Stripe itself, so it works before (or without) the webhook. */
export async function confirmCheckout(memberId: string, sessionId: string): Promise<boolean> {
  if (!/^cs_[A-Za-z0-9_]{8,}$/.test(sessionId)) return false;
  const checkout = await readPaidCheckout(await stripePlans().readCheckout(sessionId));
  if (!checkout || checkout.memberId !== memberId) return false;
  const started = await db().transaction((tx) => startFromCheckout(tx, checkout));
  if (started === "second_plan") await stripePlans().cancelNow(checkout.subscriptionId);
  return started !== "second_plan";
}

/** A renewal, or a new month after a change. Only a paid invoice opens a new month of orders. */
async function applyPaidInvoice(tx: Tx, invoice: Facts): Promise<boolean> {
  if (invoice.livemode === true || invoice.billing_reason === "subscription_create") return false;
  const parent = invoice.parent as { subscription_details?: { subscription?: unknown } } | null;
  const row = await lockByStripeId(tx, idOf(parent?.subscription_details?.subscription));
  if (!row) return false;
  const live = await readLiveSubscription(row.userId, tx);
  if (!live || live.id !== row.id) return false;
  const paidCents = Number(invoice.amount_paid);
  if (invoice.currency !== "usd" || paidCents !== live.plan.priceCents) {
    await audit(tx, { actorId: null, action: "stripe.wrong_amount", entity: "user", entityId: row.userId, data: { invoiceId: text(invoice.id), paidCents, expected: live.plan.priceCents } });
    return false;
  }
  await savePayment(tx, row.userId, paidCents, `${live.plan.name}, new month`, text(invoice.id));
  const line = ((invoice.lines as { data?: { period?: { start?: number; end?: number } }[] } | undefined)?.data ?? []).at(-1);
  if (!line?.period?.start || !line.period.end) return true;
  const start = new Date(line.period.start * 1000);
  // An older invoice that arrives late never moves the month back.
  if (live.periodStart && start <= live.periodStart) return true;
  await tx.update(subscriptions).set({ currentPeriodStart: start, currentPeriodEnd: new Date(line.period.end * 1000), ordersCountedFrom: start }).where(eq(subscriptions.id, row.id));
  return true;
}

/** Paused, ending, ended or another plan. It never moves the month: that takes a paid invoice. */
async function applyPlanState(tx: Tx, type: string, object: Facts): Promise<boolean> {
  const row = await lockByStripeId(tx, text(object.id));
  if (!row || row.status === "cancelled") return false;
  const status = text(object.status);
  const ended = type === "customer.subscription.deleted" || ["canceled", "unpaid", "incomplete_expired"].includes(status);
  const items = object.items as { data?: { price?: { lookup_key?: string | null } }[] } | undefined;
  const plan = planOfLookupKey(items?.data?.[0]?.price?.lookup_key);
  await tx
    .update(subscriptions)
    .set({
      status: ended ? "cancelled" : object.pause_collection || status === "paused" ? "paused" : "active",
      cancelAtPeriodEnd: object.cancel_at_period_end === true,
      ...(plan ? { planId: await planRowId(tx, plan) } : {}),
    })
    .where(eq(subscriptions.id, row.id));
  return true;
}

async function lockByStripeId(tx: Tx, stripeId: string) {
  if (!stripeId) return null;
  const find = () => tx.select({ id: subscriptions.id, userId: subscriptions.userId, status: subscriptions.status }).from(subscriptions).where(eq(subscriptions.stripeSubscriptionId, stripeId)).limit(1);
  const [row] = await find();
  if (!row) return null;
  await lockMember(tx, row.userId);
  return (await find())[0] ?? null;
}

async function savePayment(tx: Tx, memberId: string, amountCents: number, description: string, reference: string): Promise<void> {
  if (amountCents <= 0) return;
  await tx
    .insert(payments)
    .values({ memberId, purpose: "subscription", amountCents, status: "succeeded", gateway: "stripe", idempotencyKey: `stripe:${reference}`, reference, description, createdAt: now() })
    .onConflictDoNothing({ target: payments.idempotencyKey });
}

async function saveCard(tx: Tx, memberId: string, card: SavedCard): Promise<void> {
  const [other] = await tx.select({ id: paymentMethods.id }).from(paymentMethods).where(and(eq(paymentMethods.userId, memberId), eq(paymentMethods.isDefault, true))).limit(1);
  await tx
    .insert(paymentMethods)
    .values({ userId: memberId, stripePaymentMethodId: card.id, brand: card.brand, last4: card.last4, expMonth: card.expMonth, expYear: card.expYear, isDefault: !other })
    .onConflictDoNothing();
}
