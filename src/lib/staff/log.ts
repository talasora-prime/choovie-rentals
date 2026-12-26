// The activity list: who did what, by person, box and copy.
import { and, asc, desc, count, eq, inArray, isNull, notInArray, or, sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { auditLog, boxes, discCopies, discountCodes, discs, fees, subscriptions, titles, users } from "@/db/schema";
import { isId } from "./box-tx";
import { PAGE_SIZE, toPage, type Page } from "./paging";

export const LOG_AREAS = ["all", "boxes", "stock", "fees", "plans", "codes", "other"] as const;
export type LogArea = (typeof LOG_AREAS)[number];
/** The entities the audit rows use, per area. */
const ENTITIES: Record<Exclude<LogArea, "all" | "other">, string[]> = {
  boxes: ["box"], stock: ["title", "disc", "copy"], fees: ["fee"], plans: ["subscription"], codes: ["discount"],
};

export type LogFilter = { who: string; box: string; copy: string; area: LogArea };
export type LogRow = { id: string; at: Date; who: string | null; action: string; data: Record<string, unknown>; link: { href: string; label: string } | null; member: { id: string; name: string } | null; /** The number that was written down, also when the box itself is gone. */ box: string | null };

const personName = sql<string>`coalesce(nullif(trim(${users.name}), ''), ${users.username})`;

/** Everyone who ever did something here, for the filter. */
export async function logPeople(): Promise<{ id: string; name: string }[]> {
  return db().selectDistinct({ id: users.id, name: personName }).from(auditLog).innerJoin(users, eq(users.id, auditLog.actorId)).orderBy(asc(personName));
}

/** The newest changes for Today. Packing and checking in write a line per disc; the line of the box says the same once. */
export async function latestLog(size: number): Promise<LogRow[]> {
  return withSubjects(await logRows(notInArray(auditLog.action, ["box.disc_packed", "disc.checked_in"])).limit(size));
}

const logRows = (where: SQL | undefined) =>
  db().select({ row: auditLog, who: sql<string | null>`case when ${users.id} is null then null else ${personName} end` }).from(auditLog).leftJoin(users, eq(users.id, auditLog.actorId)).where(where).orderBy(desc(auditLog.at), desc(auditLog.id));

const boxNumber = (data: unknown): string | null => {
  const box = (data as { box?: unknown } | null)?.box;
  return typeof box === "number" || typeof box === "string" ? String(box) : null;
};

async function withSubjects(rows: Awaited<ReturnType<typeof logRows>>): Promise<LogRow[]> {
  const about = await readSubjects(rows.map(({ row }) => row));
  return rows.map(({ row, who }) => ({ id: row.id, at: row.at, who, action: row.action, data: row.data as Record<string, unknown>, link: about.get(row.id)?.link ?? null, member: about.get(row.id)?.member ?? null, box: boxNumber(row.data) }));
}

export async function readLog(filter: LogFilter, page: number): Promise<Page<LogRow>> {
  const parts: (SQL | undefined)[] = [
    filter.who === "jobs" ? isNull(auditLog.actorId) : isId(filter.who) ? eq(auditLog.actorId, filter.who) : undefined,
    filter.box ? sql`${auditLog.data}->>'box' = ${filter.box}` : undefined,
    // A copy is named in its own changes, when it was added, packed, swapped out, checked in or reported.
    filter.copy ? or(sql`${auditLog.data}->>'code' = ${filter.copy}`, sql`${auditLog.data}->>'insteadOf' = ${filter.copy}`, sql`${auditLog.data}->'codes' @> ${JSON.stringify([filter.copy])}::jsonb`) : undefined,
    filter.area === "all" ? undefined : filter.area === "other" ? sql`${auditLog.entity} not in ${Object.values(ENTITIES).flat()}` : inArray(auditLog.entity, ENTITIES[filter.area]),
  ];
  const where = and(...parts);
  const [rows, [total]] = await Promise.all([
    logRows(where).limit(PAGE_SIZE).offset((page - 1) * PAGE_SIZE),
    db().select({ n: count() }).from(auditLog).where(where),
  ]);
  return toPage(await withSubjects(rows), total?.n ?? 0, page);
}

type Subject = Pick<LogRow, "link" | "member">;

/** Where a row leads: the box, title, code or member it is about. One query per kind, not per row. */
async function readSubjects(rows: (typeof auditLog.$inferSelect)[]): Promise<Map<string, Subject>> {
  const ids = (entity: string) => [...new Set(rows.filter((row) => row.entity === entity && isId(row.entityId)).map((row) => row.entityId))];
  const some = <T>(entity: string, read: (ids: string[]) => PromiseLike<T[]>): PromiseLike<T[]> => (ids(entity).length ? read(ids(entity)) : Promise.resolve([]));
  const member = { memberId: users.id, name: personName };
  const title = { slug: titles.slug, title: titles.name };
  const [box, fee, sub, person, titleRows, disc, copy, code] = await Promise.all([
    some("box", (list) => db().select({ id: boxes.id, number: boxes.number, ...member }).from(boxes).innerJoin(users, eq(users.id, boxes.memberId)).where(inArray(boxes.id, list))),
    some("fee", (list) => db().select({ id: fees.id, number: boxes.number, ...member }).from(fees).innerJoin(users, eq(users.id, fees.memberId)).leftJoin(boxes, eq(boxes.id, fees.boxId)).where(inArray(fees.id, list))),
    some("subscription", (list) => db().select({ id: subscriptions.id, ...member }).from(subscriptions).innerJoin(users, eq(users.id, subscriptions.userId)).where(inArray(subscriptions.id, list))),
    some("user", (list) => db().select({ id: users.id, ...member }).from(users).where(inArray(users.id, list))),
    some("title", (list) => db().select({ id: titles.id, ...title }).from(titles).where(inArray(titles.id, list))),
    some("disc", (list) => db().select({ id: discs.id, ...title }).from(discs).innerJoin(titles, eq(titles.id, discs.titleId)).where(inArray(discs.id, list))),
    some("copy", (list) => db().select({ id: discCopies.id, ...title }).from(discCopies).innerJoin(discs, eq(discs.id, discCopies.discId)).innerJoin(titles, eq(titles.id, discs.titleId)).where(inArray(discCopies.id, list))),
    some("discount", (list) => db().select({ id: discountCodes.id, code: discountCodes.code }).from(discountCodes).where(inArray(discountCodes.id, list))),
  ]);
  const found = new Map<string, Subject>();
  for (const row of [...box, ...fee, ...sub, ...person]) {
    const number = "number" in row ? row.number : null;
    found.set(row.id, { link: number === null ? null : { href: `/staff/boxes/${number}`, label: `Box ${number}` }, member: { id: row.memberId, name: row.name } });
  }
  for (const row of [...titleRows, ...disc, ...copy]) found.set(row.id, { link: { href: `/staff/titles/${row.slug}`, label: row.title }, member: null });
  for (const row of code) found.set(row.id, { link: { href: `/staff/codes/${row.code}`, label: row.code }, member: null });
  return new Map(rows.flatMap((row) => { const subject = found.get(row.entityId); return subject ? [[row.id, subject] as const] : []; }));
}
