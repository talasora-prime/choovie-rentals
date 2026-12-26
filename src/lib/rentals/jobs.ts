// The daily job: end plans, renew plans, apply the return rules, charge fees that are due, hand emails to the sender.
// Every step can run again at any time and finds nothing left to do. One failing row never stops the others.
import { and, asc, countDistinct, eq, isNull, like, lte, ne, sql } from "drizzle-orm";
import { db, type DbOrTx } from "@/db";
import { auditLog, jobRuns, payments, plans, subscriptions, users } from "@/db/schema";
import { applyRenewal } from "@/lib/account/renewal";
import { audit } from "@/lib/audit";
import { forgetEndedLogins } from "@/lib/auth/ended-logins";
import { repairSearchIndex } from "@/lib/catalog/search-index";
import { now, SHOP_TIME_ZONE, shopDay, shopDayAfter } from "@/lib/clock";
import { sendQueuedEmails, type MailCounts } from "@/lib/mail/send";
import { payFor, type PaidResult } from "@/lib/payments";
import { finishOpenPayments } from "@/lib/payments/open";
import { queueEmail } from "@/lib/outbox";
import type { Actor, Database } from "@/lib/staff/box-tx";
import { oneAtATime } from "@/lib/staff/one-at-a-time";
import { chargeFee, closeFeePayments, dueFees } from "./fees";
import { applyReturnRules, boxesToWatch } from "./returns";

/** A renewal that keeps failing is tried on this many days, then left to staff. */
export const RENEWAL_TRIES = 4;

const HOUR = 3_600_000;

/** Plans the first team started as Stripe Subscriptions are billed by Stripe, so we must never charge or end them. */
const ours = isNull(subscriptions.stripeSubscriptionId);

/** Active, not ending, and its paid month is over. */
const due = (at: Date) => and(ours, eq(subscriptions.status, "active"), eq(subscriptions.cancelAtPeriodEnd, false), lte(subscriptions.currentPeriodEnd, at));

/** A cancelled plan stays usable until its paid month is over. */
export async function endPlans(at: Date, database: Database = db()): Promise<number> {
  return database.transaction(async (tx) => {
    const ended = await tx
      .update(subscriptions)
      .set({ status: "cancelled" })
      .where(and(ours, ne(subscriptions.status, "cancelled"), eq(subscriptions.cancelAtPeriodEnd, true), lte(subscriptions.currentPeriodEnd, at)))
      .returning({ id: subscriptions.id });
    for (const { id } of ended) await audit(tx, { actorId: null, action: "plan.ended", entity: "subscription", entityId: id });
    return ended.length;
  });
}

type Renewal = "renewed" | "failed" | "unanswered" | "none";

async function refusals(id: string, since: Date, database: DbOrTx): Promise<number> {
  const [row] = await database.select({ n: countDistinct(sql`${auditLog.data} ->> 'paymentId'`) }).from(auditLog).where(and(eq(auditLog.entityId, id), eq(auditLog.action, "plan.renewal_failed"), sql`${auditLog.data} ->> 'month' = ${since.toISOString()}`));
  return row?.n ?? 0;
}

/** Thrown inside the payment: the member changed, paused or cancelled the plan since we read it. */
class NotDue extends Error {}

/**
 * Charge the next month and move the period, both or neither. applyRenewal checks the plan again under the member lock, right before
 * the card is charged. The key belongs to the month: My Account uses the same one when the member pays a failed month.
 */
export async function renewPlan(id: string, at: Date, database: Database = db()): Promise<Renewal> {
  const [row] = await database
    .select({ sub: subscriptions, planName: plans.name, priceCents: plans.priceCents, email: users.email })
    .from(subscriptions)
    .innerJoin(plans, eq(plans.id, subscriptions.planId))
    .innerJoin(users, eq(users.id, subscriptions.userId))
    .where(and(eq(subscriptions.id, id), due(at)));
  const end = row?.sub.currentPeriodEnd;
  if (!row || !end) return "none";
  const prefix = `renewal:${id}:${end.toISOString()}:`;
  const tries = await database.select({ key: payments.idempotencyKey, status: payments.status }).from(payments).where(like(payments.idempotencyKey, `${prefix}%`));
  // A try without an answer is asked again with its own key. Only a refused one gets a new key, once a day.
  const open = tries.find((one) => one.status === "started");
  const today = `${prefix}${shopDay(at)}`;
  // Only refused payments count, each once. A day on which the payment service was away is not a try.
  if (!open && (tries.some((one) => one.key === today) || (await refusals(id, end, database)) >= RENEWAL_TRIES)) return "none";

  const key = open?.key ?? today;
  let charge: PaidResult<void>;
  try {
    charge = await payFor({ memberId: row.sub.userId, purpose: "subscription", amountCents: row.priceCents, description: `${row.planName}, monthly plan`, idempotencyKey: key }, async (tx) => {
      if (!(await applyRenewal(tx, row.sub.userId, key))) throw new NotDue();
      await audit(tx, { actorId: null, action: "plan.renewed", entity: "subscription", entityId: id, data: { amountCents: row.priceCents, from: end.toISOString() } });
    });
  } catch (error) {
    if (error instanceof NotDue) return "none";
    throw error;
  }
  if (charge.ok) return charge.replayed ? "none" : "renewed";
  if (charge.paymentId === null) return "unanswered";
  const { paymentId, error } = charge;
  await database.transaction(async (tx) => {
    await audit(tx, { actorId: null, action: "plan.renewal_failed", entity: "subscription", entityId: id, data: { month: end.toISOString(), paymentId, error: error.slice(0, 200) } });
    const more = (await refusals(id, end, tx)) < RENEWAL_TRIES;
    await queueEmail(tx, {
      kind: "payment_failed",
      to: row.email,
      memberId: row.sub.userId,
      dedupeKey: `payment_failed:${paymentId}`,
      data: { planName: row.planName, amountCents: row.priceCents, due: end.toISOString(), reason: error, nextTry: more ? shopDayAfter(at, 1) : null },
      at,
    });
  });
  return "failed";
}

export async function plansToRenew(at: Date, database: Database = db()): Promise<string[]> {
  const rows = await database
    .select({ id: subscriptions.id })
    .from(subscriptions)
    .where(due(at))
    .orderBy(asc(subscriptions.currentPeriodEnd));
  return rows.map((row) => row.id);
}

export type DailyCounts = {
  plansEnded: number; plansRenewed: number; renewalsFailed: number;
  reminders: number; overdue: number; labelFees: number; purchases: number;
  /** Boxes with discs missing since day 60. Staff decide about those fees. */
  toDecide: number;
  charged: number; chargesFailed: number; waived: number;
  /** Payments without an answer. The next run asks again with the same key. */
  unanswered: number;
  /** Payments that were started and never finished: what they were for was done now, the money went back, or nothing was taken. */
  paymentsApplied: number; paymentsRefunded: number; paymentsDropped: number;
  emails: MailCounts | null;
  /** Rows that threw. Details are in the server log. */
  errors: number;
};
export type JobResult<T> = { ran: true; result: T } | { ran: false; reason: "busy" };

export async function runDaily(actor: Actor = { id: null }, database: Database = db()): Promise<JobResult<DailyCounts>> {
  const result = await oneAtATime("choovie:daily", async () => {
    const at = now();
    const runId = await startRun("daily", at, database);
    const n: DailyCounts = { plansEnded: 0, plansRenewed: 0, renewalsFailed: 0, reminders: 0, overdue: 0, labelFees: 0, purchases: 0, toDecide: 0, charged: 0, chargesFailed: 0, waived: 0, unanswered: 0, paymentsApplied: 0, paymentsRefunded: 0, paymentsDropped: 0, emails: null, errors: 0 };
    if (actor.id) await audit(database, { actorId: actor.id, action: "job.started", entity: "job", entityId: "daily" });
    const step = async (what: string, work: () => Promise<void>) => {
      try {
        await work();
      } catch (error) {
        n.errors += 1;
        console.error(`Daily job: ${what} failed: ${describe(error)}`);
      }
    };
    const each = async (what: string, ids: string[], work: (id: string) => Promise<void>) => {
      for (const id of ids) await step(`${what} ${id}`, () => work(id));
    };
    // A plan change that was paid at the bank counts before the old plan would renew.
    await step("open payments", async () => {
      const open = await finishOpenPayments(at);
      n.paymentsApplied += open.applied;
      n.paymentsRefunded += open.refunded;
      n.paymentsDropped += open.dropped;
      n.unanswered += open.waiting;
    });
    // Plans that end must not renew, so they go first.
    n.plansEnded = await endPlans(at, database);
    await each("plan", await plansToRenew(at, database), async (id) => {
      const outcome = await renewPlan(id, at, database);
      if (outcome === "renewed") n.plansRenewed += 1;
      if (outcome === "failed") n.renewalsFailed += 1;
      if (outcome === "unanswered") n.unanswered += 1;
    });
    await each("box", await boxesToWatch(database), async (id) => {
      const rule = await applyReturnRules(id, database);
      if (rule === "reminded") n.reminders += 1;
      if (rule === "overdue") n.overdue += 1;
      if (rule === "label_fee") n.labelFees += 1;
      if (rule === "purchase") n.purchases += 1;
      if (rule === "to_decide") n.toDecide += 1;
    });
    await each("fee", await dueFees(at, database), async (id) => {
      const outcome = await chargeFee({ id: null }, id, false, database);
      if (outcome === "charged") n.charged += 1;
      if (outcome === "failed") n.chargesFailed += 1;
      if (outcome === "waived") n.waived += 1;
      if (outcome === "unanswered") n.unanswered += 1;
    });
    await step("fee payments", async () => {
      const closed = await closeFeePayments(database);
      n.paymentsRefunded += closed.refunded;
      n.paymentsDropped += closed.dropped;
      n.unanswered += closed.waiting;
    });
    await step("emails", async () => {
      n.emails = await sendQueuedEmails(database);
    });
    await step("ended logins", () => forgetEndedLogins(at, database));
    await finishRun(runId, n, database);
    return n;
  });
  return result ? { ran: true, result } : { ran: false, reason: "busy" };
}

/** Titles that search could not be told about when staff changed them. The search server may still be away: then the next run tries again. */
async function repairSearch(): Promise<number> {
  try {
    return await repairSearchIndex();
  } catch (error) {
    console.error(`Search repair failed, the next run tries again: ${describe(error)}`);
    return 0;
  }
}

/** Every few minutes: the waiting emails, and the search index. A run is saved only when there was something to do. */
export async function runEmails(database: Database = db()): Promise<JobResult<MailCounts & { searchTitles: number }>> {
  const [mail, searchTitles] = await Promise.all([sendQueuedEmails(database), repairSearch()]);
  if (!mail) return { ran: false, reason: "busy" };
  const result = { ...mail, searchTitles };
  if (Object.values(result).some((count) => count > 0)) await finishRun(await startRun("emails", now(), database), result, database);
  return { ran: true, result };
}

/** Error name and message, without the values of the failed query. */
function describe(error: unknown): string {
  const cause = error instanceof Error && error.cause instanceof Error ? error.cause : error;
  return cause instanceof Error ? `${cause.name}: ${cause.message}`.slice(0, 300) : "unknown error";
}

async function startRun(job: string, at: Date, database: Database): Promise<string> {
  const [row] = await database.insert(jobRuns).values({ job, forDay: shopDay(at), startedAt: at }).returning({ id: jobRuns.id });
  return row!.id;
}

async function finishRun(id: string, result: object, database: Database): Promise<void> {
  await database.update(jobRuns).set({ finishedAt: now(), result }).where(eq(jobRuns.id, id));
}

/** `due` is the first run of a shop where none has finished yet: the first 10:00 a.m. in Milwaukee after its first account was made. */
export type DailyState = { last: Date | null; due: Date | null; late: boolean };

/** Has the daily job run in time? Two hours are left for a slow start, so a new shop is not late before its first run could come. */
export async function dailyIsLate(at: Date, database: Database = db()): Promise<DailyState> {
  const [[run], [shop]] = await Promise.all([
    database.select({ last: sql<Date | null>`max(${jobRuns.finishedAt})`.mapWith(jobRuns.finishedAt) }).from(jobRuns).where(eq(jobRuns.job, "daily")),
    database
      .select({
        due: sql<Date | null>`(((min(${users.createdAt}) at time zone 'UTC' at time zone ${SHOP_TIME_ZONE}) - interval '10 hours')::date + 1 + time '10:00') at time zone ${SHOP_TIME_ZONE}`.mapWith(jobRuns.startedAt),
      })
      .from(users),
  ]);
  const last = run?.last ?? null;
  const due = last ? null : (shop?.due ?? null);
  const expected = last ? last.getTime() + 24 * HOUR : due?.getTime();
  return { last, due, late: expected !== undefined && at.getTime() > expected + 2 * HOUR };
}
