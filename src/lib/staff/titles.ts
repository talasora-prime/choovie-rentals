// Hide and show a title, confirm starter data, take a copy change back, and the codes to print.
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { auditLog, discCopies, discs, rentalOrderLines, titles } from "@/db/schema";
import { audit } from "@/lib/audit";
import { titleChanged } from "@/lib/catalog/search-index";
import { FORMAT_LABEL, FORMATS, type DiscFormat } from "@/lib/catalog/types";
import { now } from "@/lib/clock";
import { COPY_STATUSES, type CopyStatus } from "@/lib/rentals/types";
import { lockCopy, MOST_NEW_COPIES } from "./stock";
import { change, isId, Refused, type Actor, type Database, type Done, type No } from "./box-tx";

/** Hidden titles leave the shop and search at once. Orders and boxes that have them stay as they are. */
export async function setTitleHidden(actor: Actor, input: { titleId: string; hidden: boolean }, database: Database = db()): Promise<Done | No> {
  const result = await change(database, async (tx): Promise<Done> => {
    const [title] = isId(input.titleId) ? await tx.select({ name: titles.name, hidden: titles.hidden, posterKey: titles.posterKey }).from(titles).where(eq(titles.id, input.titleId)).for("update") : [];
    if (!title) throw new Refused("This title does not exist.");
    const message = input.hidden ? `${title.name} is hidden from the shop.` : title.posterKey ? `${title.name} is in the shop again.` : `${title.name} is no longer hidden, but the shop lists it only when it has a poster.`;
    if (title.hidden === input.hidden) return { ok: true, repeat: true, message };
    await tx.update(titles).set({ hidden: input.hidden, updatedAt: now() }).where(eq(titles.id, input.titleId));
    await audit(tx, { actorId: actor.id, action: input.hidden ? "title.hidden" : "title.shown", entity: "title", entityId: input.titleId, data: { title: title.name } });
    return { ok: true, message };
  });
  if (result.ok) await titleChanged(input.titleId);
  return result;
}

/** A person compared our starter data with the shelf: the facts, the cost and every copy of this disc are real. */
export function confirmDisc(actor: Actor, discId: string, database: Database = db()): Promise<Done | No> {
  return change(database, async (tx) => {
    const [disc] = isId(discId) ? await tx.select({ id: discs.id, format: discs.format, previewData: discs.previewData, title: titles.name }).from(discs).innerJoin(titles, eq(titles.id, discs.titleId)).where(eq(discs.id, discId)).for("update", { of: discs }) : [];
    if (!disc) throw new Refused("This disc does not exist.");
    const copies = await tx.update(discCopies).set({ previewData: false }).where(and(eq(discCopies.discId, disc.id), eq(discCopies.previewData, true))).returning({ code: discCopies.code });
    const message = `${FORMAT_LABEL[disc.format]} is confirmed as real.`;
    if (!disc.previewData && copies.length === 0) return { ok: true, repeat: true, message };
    await tx.update(discs).set({ previewData: false }).where(eq(discs.id, disc.id));
    await audit(tx, { actorId: actor.id, action: "disc.confirmed", entity: "disc", entityId: disc.id, data: { title: disc.title, format: disc.format, copies: copies.length } });
    return { ok: true, message };
  });
}

/** Take back the last change of a copy, only while nothing happened to it since. `stamp` comes from moveCopy. */
export function undoCopyMove(actor: Actor, input: { copyId: string; stamp: string }, database: Database = db()): Promise<Done | No> {
  return change(database, async (tx) => {
    const { copy, holder } = await lockCopy(tx, input.copyId);
    const [last] = await tx.select({ action: auditLog.action, data: auditLog.data }).from(auditLog).where(and(eq(auditLog.entity, "copy"), eq(auditLog.entityId, copy.id))).orderBy(desc(auditLog.at)).limit(1);
    const { from, to, noteBefore } = (last?.data ?? {}) as { from?: CopyStatus; to?: CopyStatus; noteBefore?: string };
    if (last?.action !== "copy.changed" || !from || !COPY_STATUSES.includes(from) || to !== copy.status || copy.updatedAt.toISOString() !== input.stamp) {
      throw new Refused(`${copy.code} changed again since then, so this cannot be undone. Set its state by hand.`);
    }
    if (from === "reserved" && !holder) throw new Refused(`The box took another copy instead of ${copy.code}. Set its state by hand.`);
    await tx.update(discCopies).set({ status: from, note: noteBefore ?? null, updatedAt: now() }).where(eq(discCopies.id, copy.id));
    await audit(tx, { actorId: actor.id, action: "copy.undone", entity: "copy", entityId: copy.id, data: { code: copy.code, from: copy.status, to: from } });
    return { ok: true, message: `Undone. ${copy.code} is ${from} again.` };
  });
}

/** Take back copies that were added by mistake, only while they still stand untouched on the shelf. */
export function undoAddCopies(actor: Actor, input: { discId: string; codes: string[] }, database: Database = db()): Promise<Done | No> {
  return change(database, async (tx) => {
    const codes = [...new Set(input.codes)].slice(0, MOST_NEW_COPIES);
    const rows = isId(input.discId) && codes.length ? await tx.select().from(discCopies).where(and(eq(discCopies.discId, input.discId), inArray(discCopies.code, codes))).for("update") : [];
    const untouched = rows.length === codes.length && rows.every((copy) => copy.status === "available" && copy.updatedAt.getTime() === copy.createdAt.getTime());
    const ids = rows.map((copy) => copy.id);
    const used = untouched && ids.length ? await tx.select({ id: rentalOrderLines.copyId }).from(rentalOrderLines).where(inArray(rentalOrderLines.copyId, ids)).limit(1) : [];
    if (!untouched || !ids.length || used.length) throw new Refused("Something already happened to these copies, so they stay. Set the ones that are not real to retired.");
    await tx.delete(discCopies).where(inArray(discCopies.id, ids));
    await audit(tx, { actorId: actor.id, action: "copies.removed", entity: "disc", entityId: input.discId, data: { count: codes.length, codes } });
    return { ok: true, message: `Undone. ${codes.length === 1 ? "The copy is" : `The ${codes.length} copies are`} gone again. Throw away labels you printed for ${codes.length === 1 ? "it" : "them"}.` };
  });
}

export type CodeLabel = { code: string; name: string; format: DiscFormat; part: string | null };
/** Ten sheets. More at once is more likely a mistake than a wish. */
export const MOST_LABELS = 300;

/** Codes to print for one title: the ones asked for, or every copy we still have. */
export async function codeLabels(slug: string, wanted: { codes: string[]; format: DiscFormat | null }): Promise<CodeLabel[]> {
  const rows = await db()
    .select({ code: discCopies.code, name: titles.name, format: discs.format, season: titles.seasonNumber, disc: titles.discNumber })
    .from(discCopies)
    .innerJoin(discs, eq(discs.id, discCopies.discId))
    .innerJoin(titles, eq(titles.id, discs.titleId))
    .where(
      and(
        eq(titles.slug, slug),
        wanted.format ? eq(discs.format, wanted.format) : undefined,
        wanted.codes.length ? inArray(discCopies.code, wanted.codes) : inArray(discCopies.status, ["available", "reserved", "out", "damaged"]),
      ),
    )
    .orderBy(asc(discCopies.createdAt), asc(discCopies.code))
    .limit(MOST_LABELS);
  return rows
    .map(({ season, disc, ...row }) => ({ ...row, part: season === null ? null : `Season ${season}${disc === null ? "" : `, disc ${disc}`}` }))
    .sort((a, b) => FORMATS.indexOf(a.format) - FORMATS.indexOf(b.format));
}

/** The title that owns a scanned code. */
export async function titleOfCode(code: string): Promise<string | null> {
  const [row] = await db().select({ slug: titles.slug }).from(discCopies).innerJoin(discs, eq(discs.id, discCopies.discId)).innerJoin(titles, eq(titles.id, discs.titleId)).where(eq(discCopies.code, code));
  return row?.slug ?? null;
}
