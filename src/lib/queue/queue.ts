import { and, asc, count, eq, sql } from "drizzle-orm";
import { db, type DbOrTx, type Tx } from "@/db";
import { cartLines, discs, queueItems, titles } from "@/db/schema";
import { lockMember } from "@/lib/rentals/lock";
import { discName, readDiscs, type DiscView } from "./discs";
import { insertAt, moveTo } from "./order";

/** A wish list, so it holds more than one month of discs. */
export const QUEUE_LIMIT = 100;

export class QueueError extends Error {
  constructor(readonly code: "unknown_disc" | "queue_full" | "not_in_queue", message: string) {
    super(message);
    this.name = "QueueError";
  }
}

export async function queuedIds(memberId: string, reader: DbOrTx = db()): Promise<string[]> {
  const rows = await reader.select({ discId: queueItems.discId }).from(queueItems).where(eq(queueItems.userId, memberId)).orderBy(asc(queueItems.position));
  return rows.map((row) => row.discId);
}

export async function queueCount(memberId: string, reader: DbOrTx = db()): Promise<number> {
  const [row] = await reader.select({ n: count() }).from(queueItems).where(eq(queueItems.userId, memberId));
  return row?.n ?? 0;
}

/** The member's queue, first disc first. */
export async function readQueue(memberId: string, reader: DbOrTx = db()): Promise<DiscView[]> {
  const ids = await queuedIds(memberId, reader);
  const found = await readDiscs(ids, reader);
  return ids.flatMap((id) => found.get(id) ?? []);
}

/** Add a disc at the end, or at a place (for undo). Adding it twice leaves the queue as it was. */
export async function addToQueue(memberId: string, discId: string, place?: number): Promise<{ ids: string[]; added: boolean; name: string }> {
  return db().transaction(async (tx) => {
    await lockMember(tx, memberId);
    const disc = (await readDiscs([discId], tx)).get(discId);
    if (!disc || disc.state === "gone") throw new QueueError("unknown_disc", "That disc is not in our catalog.");
    const ids = await queuedIds(memberId, tx);
    if (ids.includes(discId)) return { ids, added: false, name: discName(disc) };
    if (ids.length >= QUEUE_LIMIT) throw new QueueError("queue_full", `Your queue is full at ${QUEUE_LIMIT} discs. Remove one to add another.`);
    return { ids: await putInQueue(tx, memberId, ids, discId, place ?? ids.length), added: true, name: discName(disc) };
  });
}

/** Under the member lock, for a disc that is not queued yet. */
export async function putInQueue(tx: Tx, memberId: string, ids: string[], discId: string, place: number): Promise<string[]> {
  const next = insertAt(ids, discId, place);
  await tx.insert(queueItems).values({ userId: memberId, discId, position: next.length }).onConflictDoNothing();
  await savePlaces(tx, memberId, next);
  return next;
}

/** Under the member lock: these discs come first, in this order. Also past the limit, so a cancelled order loses nothing. */
export async function putOnTop(tx: Tx, memberId: string, discIds: string[]): Promise<void> {
  const top = [...new Set(discIds)];
  if (top.length === 0) return;
  const rest = (await queuedIds(memberId, tx)).filter((id) => !top.includes(id));
  await tx.insert(queueItems).values(top.map((discId, place) => ({ userId: memberId, discId, position: place + 1 }))).onConflictDoNothing();
  await savePlaces(tx, memberId, [...top, ...rest]);
}

/** Take a disc out of the queue and out of the order being built. */
export async function removeFromQueue(memberId: string, discId: string): Promise<string[]> {
  return change(memberId, discId, async (tx, ids) => {
    await tx.delete(queueItems).where(and(eq(queueItems.userId, memberId), eq(queueItems.discId, discId)));
    await tx.execute(sql`delete from ${cartLines} c using ${titles} t, ${discs} d
      where d.id = ${discId} and t.id = d.title_id and c.member_id = ${memberId} and c.slug = t.slug and c.format = d.format`);
    return ids.filter((id) => id !== discId);
  });
}

/** Move a disc to a zero-based place. 0 is the top. */
export async function moveInQueue(memberId: string, discId: string, place: number): Promise<string[]> {
  return change(memberId, discId, async (_tx, ids) => moveTo(ids, ids.indexOf(discId), place));
}

async function change(memberId: string, discId: string, next: (tx: Tx, ids: string[]) => Promise<string[]>): Promise<string[]> {
  return db().transaction(async (tx) => {
    await lockMember(tx, memberId);
    const ids = await queuedIds(memberId, tx);
    if (!ids.includes(discId)) throw new QueueError("not_in_queue", "That disc is not in your queue anymore.");
    const saved = await next(tx, ids);
    await savePlaces(tx, memberId, saved);
    return saved;
  });
}

async function savePlaces(tx: Tx, memberId: string, ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  await tx.execute(sql`update queue_items q set position = n.place
    from unnest(${sql.param(ids)}::uuid[]) with ordinality as n(disc_id, place)
    where q.user_id = ${memberId} and q.disc_id = n.disc_id and q.position <> n.place`);
}
