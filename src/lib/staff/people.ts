// Members, fees, discount codes, emails, activity and job runs: what the staff lists read, and the discount code changes.
import { and, count, desc, eq, ilike, inArray, or, sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { auditLog, boxes, discIssues, discountCodes, emailOutbox, fees, jobRuns, payments, plans, rentalOrderLines, subscriptions, users } from "@/db/schema";
import { audit } from "@/lib/audit";
import { now } from "@/lib/clock";
import { deliveryIsLive } from "@/lib/mail/delivery";
import { renderEmail, type RenderedEmail } from "@/lib/mail/render";
import { EMAIL_KINDS, type EmailKind, type FeeStatus, type UserRole } from "@/lib/rentals/types";
import { readRentalState, type RentalState } from "@/lib/rentals/state";
import { change, isId, Refused, type Actor, type Database, type Done, type No } from "./box-tx";
import { contains, PAGE_SIZE, toPage, type Page } from "./paging";

const personName = sql<string>`coalesce(nullif(trim(${users.name}), ''), ${users.username})`;
const personMatches = (q: string) => or(ilike(users.email, contains(q)), ilike(users.name, contains(q)), ilike(users.username, contains(q)));

async function total(query: PromiseLike<{ n: number }[]>): Promise<number> {
  return (await query)[0]?.n ?? 0;
}

// Members

export const MEMBER_FILTERS = ["all", "active", "paused", "no-plan", "late", "staff"] as const;
export type MemberFilter = (typeof MEMBER_FILTERS)[number];
export type MemberRow = { id: string; name: string; email: string; role: UserRole; createdAt: Date; plan: string | null; planStatus: string | null; periodEnd: Date | null; ending: boolean | null; liveBoxes: number };

/** `late` holds the members of the filter "late": pausedForReturns in members.ts works them out. */
export async function listMembers(q: string, filter: MemberFilter, page: number, late: string[] = []): Promise<Page<MemberRow>> {
  const live = and(eq(subscriptions.userId, users.id), inArray(subscriptions.status, ["active", "paused"]));
  const only: Record<MemberFilter, SQL | undefined> = {
    all: undefined, active: eq(subscriptions.status, "active"), paused: eq(subscriptions.status, "paused"),
    "no-plan": and(sql`${subscriptions.id} is null`, eq(users.role, "member")), late: inArray(users.id, late), staff: inArray(users.role, ["staff", "admin"]),
  };
  const where = and(q ? personMatches(q) : undefined, only[filter]);
  const [rows, n] = await Promise.all([
    db()
      .select({
        id: users.id, name: personName, email: users.email, role: users.role, createdAt: users.createdAt, plan: plans.name, planStatus: subscriptions.status, periodEnd: subscriptions.currentPeriodEnd, ending: subscriptions.cancelAtPeriodEnd,
        liveBoxes: sql<number>`(select count(*) from ${boxes} b where b.member_id = ${users.id} and b.status not in ('closed', 'cancelled'))`.mapWith(Number),
      })
      .from(users).leftJoin(subscriptions, live).leftJoin(plans, eq(plans.id, subscriptions.planId))
      .where(where).orderBy(desc(users.createdAt), desc(users.id)).limit(PAGE_SIZE).offset((page - 1) * PAGE_SIZE),
    total(db().select({ n: count() }).from(users).leftJoin(subscriptions, live).where(where)),
  ]);
  return toPage(rows, n, page);
}

export type MemberDetail = {
  id: string; name: string; username: string; email: string; role: UserRole; createdAt: Date; emailConfirmedAt: Date | null;
  rentals: RentalState;
  boxes: { number: number; status: string; openedAt: Date; closedAt: Date | null }[];
  fees: (typeof fees.$inferSelect)[];
  issues: { id: string; title: string; note: string; status: string; reportedAt: Date }[];
  payments: (typeof payments.$inferSelect)[];
  emails: { id: string; kind: string; status: string; createdAt: Date }[];
};

export async function readMember(id: string): Promise<MemberDetail | null> {
  const [user] = isId(id) ? await db().select({ id: users.id, name: personName, username: users.username, email: users.email, role: users.role, createdAt: users.createdAt, emailConfirmedAt: users.emailConfirmedAt }).from(users).where(eq(users.id, id)) : [];
  if (!user) return null;
  const [rentals, boxRows, feeRows, issues, paid, emails] = await Promise.all([
    readRentalState(id),
    db().select({ number: boxes.number, status: boxes.status, openedAt: boxes.openedAt, closedAt: boxes.closedAt }).from(boxes).where(eq(boxes.memberId, id)).orderBy(desc(boxes.openedAt)).limit(PAGE_SIZE),
    db().select().from(fees).where(eq(fees.memberId, id)).orderBy(desc(fees.createdAt)).limit(PAGE_SIZE),
    db().select({ id: discIssues.id, title: rentalOrderLines.title, note: discIssues.note, status: discIssues.status, reportedAt: discIssues.reportedAt }).from(discIssues).innerJoin(rentalOrderLines, eq(rentalOrderLines.lineId, discIssues.lineId)).where(eq(discIssues.memberId, id)).orderBy(desc(discIssues.reportedAt)).limit(PAGE_SIZE),
    db().select().from(payments).where(eq(payments.memberId, id)).orderBy(desc(payments.createdAt)).limit(PAGE_SIZE),
    db().select({ id: emailOutbox.id, kind: emailOutbox.kind, status: emailOutbox.status, createdAt: emailOutbox.createdAt }).from(emailOutbox).where(eq(emailOutbox.memberId, id)).orderBy(desc(emailOutbox.createdAt)).limit(20),
  ]);
  return { ...user, rentals, boxes: boxRows, fees: feeRows, issues, payments: paid, emails };
}

// Fees

export const FEE_FILTERS = ["pending", "failed", "notified", "charged", "waived", "all"] as const;
export type FeeRow = typeof fees.$inferSelect & { member: string; box: number | null };

export async function listFees(filter: FeeStatus | "all", page: number): Promise<Page<FeeRow>> {
  const where = filter === "all" ? undefined : eq(fees.status, filter);
  const [rows, n] = await Promise.all([
    db().select({ fee: fees, member: personName, box: boxes.number }).from(fees).innerJoin(users, eq(users.id, fees.memberId)).leftJoin(boxes, eq(boxes.id, fees.boxId)).where(where).orderBy(desc(fees.createdAt), desc(fees.id)).limit(PAGE_SIZE).offset((page - 1) * PAGE_SIZE),
    total(db().select({ n: count() }).from(fees).where(where)),
  ]);
  return toPage(rows.map(({ fee, member, box }) => ({ ...fee, member, box })), n, page);
}

// Discount codes

export type CodeRow = typeof discountCodes.$inferSelect;
export const listCodes = (): Promise<CodeRow[]> => db().select().from(discountCodes).orderBy(desc(discountCodes.active), desc(discountCodes.createdAt)).limit(200);

/** Why a code cannot be used right now, or null when it can. */
export function codeState(code: CodeRow, at: Date): "off" | "not started" | "ended" | "used up" | null {
  if (!code.active) return "off";
  if (code.startsAt && code.startsAt > at) return "not started";
  if (code.endsAt && code.endsAt <= at) return "ended";
  return code.maxUses !== null && code.uses >= code.maxUses ? "used up" : null;
}

export function createCode(actor: Actor, input: { code: string; description: string; percentOff: number; maxUses: number | null; startsAt: Date | null; endsAt: Date | null }, database: Database = db()): Promise<Done | No> {
  return change(database, async (tx) => {
    const code = input.code.trim().toUpperCase();
    if (!/^[A-Z0-9][A-Z0-9-]{2,29}$/.test(code)) throw new Refused("A code has 3 to 30 letters, digits or hyphens.");
    if (!Number.isInteger(input.percentOff) || input.percentOff < 1 || input.percentOff > 100) throw new Refused("The discount is between 1 and 100 percent.");
    if (input.maxUses !== null && (!Number.isInteger(input.maxUses) || input.maxUses < 1 || input.maxUses > 1_000_000)) throw new Refused("The limit must be 1 or more, or empty for no limit.");
    if (input.startsAt && input.endsAt && input.endsAt <= input.startsAt) throw new Refused("The last day cannot be before the first day.");
    if (input.endsAt && input.endsAt <= now()) throw new Refused("The last day is already over.");
    const [row] = await tx
      .insert(discountCodes)
      .values({ code, description: input.description.trim().slice(0, 200), percentOff: input.percentOff, maxUses: input.maxUses, startsAt: input.startsAt, endsAt: input.endsAt, createdAt: now() })
      .onConflictDoNothing({ target: discountCodes.code })
      .returning({ id: discountCodes.id });
    if (!row) throw new Refused(`${code} exists already.`);
    await audit(tx, { actorId: actor.id, action: "code.created", entity: "discount", entityId: row.id, data: { code, percentOff: input.percentOff, maxUses: input.maxUses } });
    return { ok: true, message: `${code} is ready to use.` };
  });
}

export function switchCode(actor: Actor, input: { codeId: string; active: boolean }, database: Database = db()): Promise<Done | No> {
  return change(database, async (tx) => {
    const [code] = isId(input.codeId) ? await tx.select().from(discountCodes).where(eq(discountCodes.id, input.codeId)).for("update") : [];
    if (!code) throw new Refused("This code does not exist.");
    const message = `${code.code} is ${input.active ? "on" : "off"}.`;
    if (code.active === input.active) return { ok: true, repeat: true, message };
    await tx.update(discountCodes).set({ active: input.active }).where(eq(discountCodes.id, code.id));
    await audit(tx, { actorId: actor.id, action: input.active ? "code.on" : "code.off", entity: "discount", entityId: code.id, data: { code: code.code } });
    return { ok: true, message };
  });
}

// Emails

export const MAIL_FILTERS = ["all", "held", "queued", "sent", "failed"] as const;
export type MailRow = { id: string; to: string; kind: EmailKind; status: string; attempts: number; lastError: string | null; createdAt: Date; sentAt: Date | null; subject: string };

const isKind = (value: string): value is EmailKind => (EMAIL_KINDS as readonly string[]).includes(value);

function render(kind: string, data: unknown): RenderedEmail {
  try {
    return renderEmail(kind, (data ?? {}) as Record<string, unknown>);
  } catch {
    return { subject: "This email cannot be shown", text: "", html: "" };
  }
}

export async function listEmails(filter: (typeof MAIL_FILTERS)[number], kind: string, q: string, page: number): Promise<Page<MailRow>> {
  const where = and(filter === "all" ? undefined : eq(emailOutbox.status, filter), isKind(kind) ? eq(emailOutbox.kind, kind) : undefined, q ? ilike(emailOutbox.toAddress, contains(q)) : undefined);
  const [rows, n] = await Promise.all([
    db().select().from(emailOutbox).where(where).orderBy(desc(emailOutbox.createdAt), desc(emailOutbox.id)).limit(PAGE_SIZE).offset((page - 1) * PAGE_SIZE),
    total(db().select({ n: count() }).from(emailOutbox).where(where)),
  ]);
  return toPage(rows.map(({ toAddress, data, id, kind: what, status, attempts, lastError, createdAt, sentAt }) => ({ id, to: toAddress, kind: what, status, attempts, lastError, createdAt, sentAt, subject: render(what, data).subject })), n, page);
}

export async function readEmail(id: string): Promise<(MailRow & { memberId: string | null; mail: RenderedEmail }) | null> {
  const [row] = isId(id) ? await db().select().from(emailOutbox).where(eq(emailOutbox.id, id)) : [];
  if (!row) return null;
  const mail = render(row.kind, row.data);
  return { id: row.id, to: row.toAddress, kind: row.kind, status: row.status, attempts: row.attempts, lastError: row.lastError, createdAt: row.createdAt, sentAt: row.sentAt, memberId: row.memberId, subject: mail.subject, mail };
}

export const emailsLeaveTheSite = () => deliveryIsLive();

// Activity and jobs

export type ActivityRow = { id: string; at: Date; who: string | null; action: string; entity: string; entityId: string; data: Record<string, unknown> };

export async function listActivity(q: string, area: string, page: number): Promise<Page<ActivityRow>> {
  const where = and(area ? ilike(auditLog.action, `${contains(area).slice(1, -1)}.%`) : undefined, q ? or(personMatches(q), ilike(auditLog.action, contains(q)), sql`${auditLog.data}::text ilike ${contains(q)}`) : undefined);
  const [rows, n] = await Promise.all([
    db().select({ row: auditLog, who: sql<string | null>`case when ${users.id} is null then null else ${personName} end` }).from(auditLog).leftJoin(users, eq(users.id, auditLog.actorId)).where(where).orderBy(desc(auditLog.at), desc(auditLog.id)).limit(PAGE_SIZE).offset((page - 1) * PAGE_SIZE),
    total(db().select({ n: count() }).from(auditLog).leftJoin(users, eq(users.id, auditLog.actorId)).where(where)),
  ]);
  return toPage(rows.map(({ row, who }) => ({ id: row.id, at: row.at, who, action: row.action, entity: row.entity, entityId: row.entityId, data: row.data as Record<string, unknown> })), n, page);
}

export type RunRow = typeof jobRuns.$inferSelect;
export const listRuns = (): Promise<RunRow[]> => db().select().from(jobRuns).orderBy(desc(jobRuns.startedAt)).limit(PAGE_SIZE);
