import { and, asc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { findTitle } from "@/lib/catalog";
import { discFormat, discs, queueItems, titles } from "@/db/schema";
import { addToEnd, applyOrder, moveTo, moveToTop, QueueError, remove } from "./order";

type Database = ReturnType<typeof db>;
type Reader = Pick<Database, "select">;
type Mutator = Reader & Pick<Database, "insert" | "update" | "delete" | "execute">;
type Writer = Mutator & Pick<Database, "transaction">;

export type QueueEntry = {
  id: string;
  discId: string;
  position: number;
  slug: string;
  name: string;
  kind: "movie" | "show";
  year: number | null;
  rating: string | null;
  runtimeMinutes: number | null;
  format: (typeof discFormat.enumValues)[number];
};

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isUuid(value: string): boolean {
  return uuidPattern.test(value);
}

function isFormat(value: string): value is QueueEntry["format"] {
  return (discFormat.enumValues as readonly string[]).includes(value);
}

export async function findDiscId(database: Reader, slug: string, format: string): Promise<string | null> {
  if (!isFormat(format)) return null;
  const [row] = await database
    .select({ id: discs.id })
    .from(discs)
    .innerJoin(titles, eq(discs.titleId, titles.id))
    .where(and(eq(titles.slug, slug), eq(discs.format, format)))
    .limit(1);
  return row?.id ?? null;
}

/** A sample movie or show can be queued when it offers that disc format. SD on Blu-Ray is not one of those formats. */
export function queueableSampleFormat(slug: string, format: string): boolean {
  if (!isFormat(format)) return false;
  const sample = findTitle(slug);
  return Boolean(sample && sample.formats.includes(format));
}

/**
 * The disc for a queue add. A sample title that is not in Postgres yet gets its title and disc rows,
 * the same way the seed loads movies. An unknown slug or a non-disc format stays unresolved.
 */
export async function resolveCatalogDisc(database: Writer, slug: string, format: string): Promise<string | null> {
  if (!isFormat(format)) return null;
  const existing = await findDiscId(database, slug, format);
  if (existing) return existing;
  if (!queueableSampleFormat(slug, format)) return null;
  const sample = findTitle(slug);
  if (!sample) return null;

  await database
    .insert(titles)
    .values({
      slug: sample.slug,
      name: sample.name,
      kind: sample.kind,
      year: sample.year,
      synopsis: sample.synopsis,
      rating: sample.rating,
      genres: sample.genres,
      comingSoon: sample.comingSoon === true,
    })
    .onConflictDoNothing();
  const [title] = await database.select({ id: titles.id }).from(titles).where(eq(titles.slug, sample.slug)).limit(1);
  if (!title) return null;
  const again = await findDiscId(database, slug, format);
  if (again) return again;
  const [created] = await database.insert(discs).values({ titleId: title.id, format }).returning({ id: discs.id });
  return created?.id ?? null;
}

export async function listQueue(database: Reader, memberId: string): Promise<QueueEntry[]> {
  return database
    .select({
      id: queueItems.id,
      discId: queueItems.discId,
      position: queueItems.position,
      slug: titles.slug,
      name: titles.name,
      kind: titles.kind,
      year: titles.year,
      rating: titles.rating,
      runtimeMinutes: titles.runtimeMinutes,
      format: discs.format,
    })
    .from(queueItems)
    .innerJoin(discs, eq(queueItems.discId, discs.id))
    .innerJoin(titles, eq(discs.titleId, titles.id))
    .where(eq(queueItems.userId, memberId))
    .orderBy(asc(queueItems.position));
}

async function discIds(database: Reader, memberId: string): Promise<string[]> {
  const rows = await database
    .select({ discId: queueItems.discId })
    .from(queueItems)
    .where(eq(queueItems.userId, memberId))
    .orderBy(asc(queueItems.position));
  return rows.map((row) => row.discId);
}

async function saveOrder(database: Mutator, memberId: string, order: readonly string[]) {
  const current = await database.select({ id: queueItems.id, discId: queueItems.discId }).from(queueItems).where(eq(queueItems.userId, memberId));
  const keep = new Set(order);
  for (const row of current) {
    if (!keep.has(row.discId)) await database.delete(queueItems).where(eq(queueItems.id, row.id));
  }
  for (let index = 0; index < order.length; index += 1) {
    await database
      .update(queueItems)
      .set({ position: index + 1 })
      .where(and(eq(queueItems.userId, memberId), eq(queueItems.discId, order[index]!)));
  }
}

async function locked<T>(database: Writer, memberId: string, change: (tx: Mutator, order: string[]) => Promise<T>): Promise<T> {
  return database.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${memberId}), 0)`);
    const order = await discIds(tx, memberId);
    return change(tx, order);
  });
}

export async function addDisc(database: Writer, memberId: string, discId: string, options: { maxTitles: number }): Promise<QueueEntry[]> {
  return locked(database, memberId, async (tx, order) => {
    const [disc] = await tx.select({ id: discs.id }).from(discs).where(eq(discs.id, discId)).limit(1);
    if (!disc) throw new QueueError("unknown_disc", "That disc is not in the catalog.");
    if (order.includes(discId)) return listQueue(tx, memberId);
    if (order.length >= options.maxTitles) throw new QueueError("limit", "Queue limit reached");
    const next = addToEnd(order, discId);
    await tx.insert(queueItems).values({ userId: memberId, discId, position: next.length });
    return listQueue(tx, memberId);
  });
}

export async function removeDisc(database: Writer, memberId: string, discId: string): Promise<QueueEntry[]> {
  return locked(database, memberId, async (tx, order) => {
    const next = remove(order, discId);
    await saveOrder(tx, memberId, next);
    return listQueue(tx, memberId);
  });
}

export async function moveDiscToTop(database: Writer, memberId: string, discId: string): Promise<QueueEntry[]> {
  return locked(database, memberId, async (tx, order) => {
    await saveOrder(tx, memberId, moveToTop(order, discId));
    return listQueue(tx, memberId);
  });
}

export async function moveDiscTo(database: Writer, memberId: string, discId: string, toIndex: number): Promise<QueueEntry[]> {
  return locked(database, memberId, async (tx, order) => {
    await saveOrder(tx, memberId, moveTo(order, discId, toIndex));
    return listQueue(tx, memberId);
  });
}

export async function setQueueOrder(database: Writer, memberId: string, next: readonly string[]): Promise<QueueEntry[]> {
  return locked(database, memberId, async (tx, order) => {
    await saveOrder(tx, memberId, applyOrder(order, next));
    return listQueue(tx, memberId);
  });
}
