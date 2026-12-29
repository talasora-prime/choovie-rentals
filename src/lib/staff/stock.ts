// Titles, their discs and the physical copies.
import { and, asc, count, desc, eq, exists, ilike, inArray, isNull, or, sql, type SQL } from "drizzle-orm";
import { db, type Tx } from "@/db";
import { boxes, discCopies, discs, rentalOrderLines, rentalOrders, titles } from "@/db/schema";
import { audit } from "@/lib/audit";
import { comingSoonNow, isOut } from "@/lib/catalog/release";
import { titleChanged } from "@/lib/catalog/search-index";
import { FORMAT_LABEL, FORMATS, isDiscFormat, type DiscFormat } from "@/lib/catalog/types";
import { now } from "@/lib/clock";
import { newDiscCode, normalizeDiscCode } from "@/lib/rentals/codes";
import { COPY_STATUSES, type BoxStatus, type CopyStatus } from "@/lib/rentals/types";
import { change, holdersOf, isId, lockBox, Refused, type Actor, type Database, type Done, type Holder, type No } from "./box-tx";
import { contains, PAGE_SIZE, toPage, type Page } from "./paging";

export const TITLE_FILTERS = ["all", "movies", "shows", "coming-soon", "hidden", "none-left", "low", "problems", "preview"] as const;
export type TitleFilter = (typeof TITLE_FILTERS)[number];

export type TitleRow = {
  id: string; slug: string; name: string; year: number | null; kind: "movie" | "show"; seasonNumber: number | null; discNumber: number | null;
  hidden: boolean; comingSoon: boolean; posterKey: string | null; posterColor: string | null;
  discs: { format: DiscFormat; copies: number; available: number; previewData: boolean }[];
};

const hasCopy = (condition: SQL) =>
  exists(db().select({ one: sql`1` }).from(discs).innerJoin(discCopies, eq(discCopies.discId, discs.id)).where(and(eq(discs.titleId, titles.id), condition)));

/** A format with this many copies on the shelf, or fewer, is low. */
export const LOW_STOCK = 1;

/** Copies on the shelf in the format that has the fewest. A title without a disc has none. */
const fewest = sql`(select coalesce(min(n), 0) from (select count(c.id) filter (where c.status = 'available') as n from ${discs} d left join ${discCopies} c on c.disc_id = d.id where d.title_id = ${titles.id} group by d.id) s)`;

const isLow = () => and(isOut(), eq(titles.hidden, false), sql`${fewest} <= ${LOW_STOCK}`)!;

export async function countLow(): Promise<number> {
  const [row] = await db().select({ n: count() }).from(titles).where(isLow());
  return row?.n ?? 0;
}

export async function searchTitles(q: string, filter: TitleFilter, page: number, { format, lowFirst = false }: { format?: DiscFormat | null; lowFirst?: boolean } = {}): Promise<Page<TitleRow>> {
  const code = normalizeDiscCode(q);
  const matches = q ? or(ilike(titles.name, contains(q)), ilike(titles.slug, contains(q)), code ? hasCopy(eq(discCopies.code, code)) : undefined) : undefined;
  const filters: Record<TitleFilter, SQL | undefined> = {
    all: undefined,
    movies: eq(titles.kind, "movie"),
    shows: eq(titles.kind, "show"),
    "coming-soon": comingSoonNow(),
    hidden: eq(titles.hidden, true),
    "none-left": and(isOut(), eq(titles.hidden, false), sql`not ${hasCopy(eq(discCopies.status, "available"))}`),
    low: isLow(),
    problems: hasCopy(inArray(discCopies.status, ["damaged", "lost"])),
    preview: exists(db().select({ one: sql`1` }).from(discs).where(and(eq(discs.titleId, titles.id), eq(discs.previewData, true)))),
  };
  const inFormat = format ? exists(db().select({ one: sql`1` }).from(discs).where(and(eq(discs.titleId, titles.id), eq(discs.format, format)))) : undefined;
  const where = and(matches, filters[filter], inFormat);
  const [rows, [total]] = await Promise.all([
    db()
      .select({ id: titles.id, slug: titles.slug, name: titles.name, year: titles.year, kind: titles.kind, seasonNumber: titles.seasonNumber, discNumber: titles.discNumber, hidden: titles.hidden, comingSoon: comingSoonNow(), posterKey: titles.posterKey, posterColor: titles.posterColor })
      .from(titles)
      .where(where)
      .orderBy(...(lowFirst ? [asc(sql`(${titles.hidden} or ${comingSoonNow()})`), asc(fewest)] : []), asc(titles.sortName), asc(titles.seasonNumber), asc(titles.discNumber), asc(titles.id))
      .limit(PAGE_SIZE)
      .offset((page - 1) * PAGE_SIZE),
    db().select({ n: count() }).from(titles).where(where),
  ]);
  const stock = rows.length
    ? await db()
        .select({
          titleId: discs.titleId, format: discs.format, previewData: discs.previewData,
          copies: sql<number>`count(${discCopies.id}) filter (where ${discCopies.status} not in ('lost', 'sold', 'retired'))`.mapWith(Number),
          available: sql<number>`count(${discCopies.id}) filter (where ${discCopies.status} = 'available')`.mapWith(Number),
        })
        .from(discs)
        .leftJoin(discCopies, eq(discCopies.discId, discs.id))
        .where(inArray(discs.titleId, rows.map((row) => row.id)))
        .groupBy(discs.id)
    : [];
  const byTitle = Map.groupBy(stock, (item) => item.titleId);
  const inOrder = (a: { format: DiscFormat }, b: { format: DiscFormat }) => FORMATS.indexOf(a.format) - FORMATS.indexOf(b.format);
  return toPage(rows.map((row) => ({ ...row, discs: (byTitle.get(row.id) ?? []).sort(inOrder) })), total?.n ?? 0, page);
}

export type CopyRow = { id: string; code: string; status: CopyStatus; note: string | null; previewData: boolean; updatedAt: Date; box: number | null };
export type DiscDetail = typeof discs.$inferSelect & { copies: CopyRow[] };
/** comingSoon is what staff ticked, for the form. isComingSoon says whether it still holds. */
export type TitleStock = typeof titles.$inferSelect & { discs: DiscDetail[] };

export async function readTitle(slug: string): Promise<TitleStock | null> {
  const [title] = await db().select().from(titles).where(eq(titles.slug, slug));
  if (!title) return null;
  const rows = await db().select().from(discs).where(eq(discs.titleId, title.id));
  const copies = rows.length ? await db().select().from(discCopies).where(inArray(discCopies.discId, rows.map((row) => row.id))).orderBy(asc(discCopies.createdAt), asc(discCopies.code)) : [];
  const held = copies.filter((copy) => copy.status === "reserved" || copy.status === "out").map((copy) => copy.id);
  const holders = held.length
    ? await db()
        .select({ copyId: rentalOrderLines.copyId, number: boxes.number })
        .from(rentalOrderLines)
        .innerJoin(rentalOrders, eq(rentalOrders.id, rentalOrderLines.orderId))
        .innerJoin(boxes, eq(boxes.id, rentalOrders.boxId))
        .where(and(inArray(rentalOrderLines.copyId, held), isNull(rentalOrderLines.condition), eq(rentalOrders.status, "placed")))
        .orderBy(desc(boxes.openedAt))
    : [];
  const boxOf = (id: string) => holders.find((holder) => holder.copyId === id)?.number ?? null;
  return {
    ...title,
    discs: rows
      .sort((a, b) => FORMATS.indexOf(a.format) - FORMATS.indexOf(b.format))
      .map((row) => ({ ...row, copies: copies.filter((copy) => copy.discId === row.id).map(({ id, code, status, note, previewData, updatedAt }) => ({ id, code, status, note, previewData, updatedAt, box: boxOf(id) })) })),
  };
}

export type TitleFacts = {
  name: string; year: number | null; rating: string | null; runtimeMinutes: number | null; director: string | null; cast: string[]; genres: string[];
  label: string | null; synopsis: string | null; trailerUrl: string | null; releaseDate: string | null; comingSoon: boolean;
};

const line = (value: string | null, max: number, what: string) => {
  const text = value?.trim() ?? "";
  if (text.length > max) throw new Refused(`${what} is too long.`);
  return text || null;
};
const whole = (value: number | null, min: number, max: number, what: string) => {
  if (value !== null && (!Number.isInteger(value) || value < min || value > max)) throw new Refused(`${what} must be a number between ${min} and ${max}.`);
  return value;
};

/** The facts as they are saved. Refuses what cannot be right. */
export function factValues(facts: TitleFacts) {
  const name = line(facts.name, 200, "The name");
  if (!name) throw new Refused("Enter a name.");
  const trailerUrl = line(facts.trailerUrl, 500, "The trailer link");
  if (trailerUrl && !(URL.canParse(trailerUrl) && new URL(trailerUrl).protocol === "https:")) throw new Refused("The trailer link must start with https://.");
  const releaseDate = facts.releaseDate ? new Date(`${facts.releaseDate}T00:00:00Z`) : null;
  if (releaseDate && Number.isNaN(releaseDate.getTime())) throw new Refused("Enter the release day as year-month-day.");
  const list = (items: string[]) => [...new Set(items.map((item) => item.trim()).filter(Boolean))].slice(0, 40);
  return {
    name, sortName: name.toLowerCase().replace(/^(the|a|an) /, ""), year: whole(facts.year, 1880, 2100, "The year"), rating: line(facts.rating, 20, "The rating"),
    runtimeMinutes: whole(facts.runtimeMinutes, 1, 2000, "The runtime"), director: line(facts.director, 200, "The director"), cast: list(facts.cast), genres: list(facts.genres),
    label: line(facts.label, 100, "The label"), synopsis: line(facts.synopsis, 4000, "The synopsis"), trailerUrl, releaseDate, comingSoon: facts.comingSoon,
  };
}

/** `seen` is the updatedAt the form was made from, so two people cannot undo each other without noticing. */
export async function updateTitle(actor: Actor, titleId: string, facts: TitleFacts, seen: string, database: Database = db()): Promise<Done | No> {
  const result = await change(database, async (tx): Promise<Done> => {
    const [before] = isId(titleId) ? await tx.select().from(titles).where(eq(titles.id, titleId)).for("update") : [];
    if (!before) throw new Refused("This title does not exist.");
    if (seen !== before.updatedAt.toISOString()) throw new Refused("Someone else changed this title while you were typing. Copy what you need, load the page again and save then.");
    const values = factValues(facts);
    const changed = (Object.keys(values) as (keyof typeof values)[]).filter((key) => JSON.stringify(values[key]) !== JSON.stringify(before[key]));
    if (changed.length === 0) return { ok: true, repeat: true, message: "Nothing changed." };
    await tx.update(titles).set({ ...values, updatedAt: now() }).where(eq(titles.id, titleId));
    await audit(tx, { actorId: actor.id, action: "title.edited", entity: "title", entityId: titleId, data: { title: values.name, changed } });
    return { ok: true, message: "Saved." };
  });
  if (result.ok) await titleChanged(titleId);
  return result;
}

export function addFormat(actor: Actor, input: { titleId: string; format: string; replacementCents: number }, database: Database = db()): Promise<Done | No> {
  return change(database, async (tx) => {
    const [title] = isId(input.titleId) ? await tx.select({ id: titles.id, name: titles.name }).from(titles).where(eq(titles.id, input.titleId)) : [];
    if (!title) throw new Refused("This title does not exist.");
    if (!isDiscFormat(input.format)) throw new Refused("Choose a format.");
    const [row] = await tx.insert(discs).values({ titleId: title.id, format: input.format, replacementCents: cost(input.replacementCents), previewData: false }).onConflictDoNothing({ target: [discs.titleId, discs.format] }).returning({ id: discs.id });
    if (!row) throw new Refused(`This title already has ${FORMAT_LABEL[input.format]}.`);
    await audit(tx, { actorId: actor.id, action: "disc.added", entity: "disc", entityId: row.id, data: { title: title.name, format: input.format } });
    return { ok: true, message: `${FORMAT_LABEL[input.format]} added. Add its copies next.` };
  });
}

export function cost(cents: number): number {
  if (!Number.isInteger(cents) || cents < 1 || cents > 100_000) throw new Refused("Enter a replacement cost above zero, up to $1,000.00.");
  return cents;
}

/** What the disc form was made from. Discs keep no time of change. */
export const discStamp = (disc: Pick<typeof discs.$inferSelect, "replacementCents" | "features">) => JSON.stringify([disc.replacementCents, disc.features]);

/** Sound and dynamic range, and the replacement cost. Saving means a person checked it, so the "preview data" mark goes. */
export function updateDisc(actor: Actor, input: { discId: string; replacementCents: number; features: string[]; seen?: string }, database: Database = db()): Promise<Done | No> {
  return change(database, async (tx) => {
    const [before] = isId(input.discId) ? await tx.select().from(discs).where(eq(discs.id, input.discId)).for("update") : [];
    if (!before) throw new Refused("This disc does not exist.");
    if (input.seen !== undefined && input.seen !== discStamp(before)) throw new Refused("Someone else changed this disc while you were typing. Load the page again and save then.");
    const features = [...new Set(input.features.map((item) => item.trim()).filter(Boolean))].slice(0, 12);
    if (features.some((item) => item.length > 40)) throw new Refused("A sound or picture feature is too long.");
    const replacementCents = cost(input.replacementCents);
    await tx.update(discs).set({ features, replacementCents, previewData: false }).where(eq(discs.id, before.id));
    await audit(tx, { actorId: actor.id, action: "disc.edited", entity: "disc", entityId: before.id, data: { format: before.format, costFrom: before.replacementCents, costTo: replacementCents, features } });
    return { ok: true, message: `${FORMAT_LABEL[before.format]} saved.` };
  });
}

export const MOST_NEW_COPIES = 50;

/** New copies on the shelf, each with a code of its own. */
export async function makeCopies(tx: Tx, discId: string, count: number): Promise<string[]> {
  const codes: string[] = [];
  // Codes are random, so one may be taken. Then the next round makes up for it.
  for (let round = 0; codes.length < count; round += 1) {
    if (round > 20) throw new Error("No free disc codes.");
    const batch = Array.from({ length: count - codes.length }, () => ({ discId, code: newDiscCode(), previewData: false }));
    const rows = await tx.insert(discCopies).values(batch).onConflictDoNothing({ target: discCopies.code }).returning({ code: discCopies.code });
    codes.push(...rows.map((row) => row.code));
  }
  return codes;
}

export async function addCopies(actor: Actor, input: { discId: string; count: number }, database: Database = db()): Promise<(Done & { codes: string[] }) | No> {
  return change(database, async (tx) => {
    const [disc] = isId(input.discId) ? await tx.select({ id: discs.id, format: discs.format }).from(discs).where(eq(discs.id, input.discId)) : [];
    if (!disc) throw new Refused("This disc does not exist.");
    if (!Number.isInteger(input.count) || input.count < 1 || input.count > MOST_NEW_COPIES) throw new Refused(`Add between 1 and ${MOST_NEW_COPIES} copies at a time.`);
    const codes = await makeCopies(tx, disc.id, input.count);
    await audit(tx, { actorId: actor.id, action: "copies.added", entity: "disc", entityId: disc.id, data: { count: codes.length, codes } });
    return { ok: true, message: `${codes.length} ${codes.length === 1 ? "copy" : "copies"} added. Print the codes and stick them on the sleeves.`, codes };
  });
}

/** What a person may do by hand. Reserved, out and sold belong to the box steps. */
export const COPY_MOVES: Record<CopyStatus, readonly CopyStatus[]> = {
  available: ["damaged", "lost", "retired"],
  reserved: ["damaged", "lost"],
  out: [],
  damaged: ["available", "retired"],
  lost: ["available", "retired"],
  sold: [],
  retired: ["available"],
};

const BEFORE_SHIPPING: BoxStatus[] = ["open", "ready", "packed"];

/** The copy, locked, and the box that still needs it. Boxes are locked before copies, as everywhere, so that box cannot be packed or changed meanwhile. */
export async function lockCopy(tx: Tx, copyId: string): Promise<{ copy: typeof discCopies.$inferSelect; holder: Holder | undefined }> {
  const before = isId(copyId) ? await holdersOf(tx, copyId) : [];
  for (const boxId of [...new Set(before.map((holder) => holder.boxId))].sort()) await lockBox(tx, boxId);
  const [copy] = isId(copyId) ? await tx.select().from(discCopies).where(eq(discCopies.id, copyId)).for("update") : [];
  if (!copy) throw new Refused("This copy does not exist.");
  const holders = await holdersOf(tx, copy.id);
  if (holders.some((holder) => !before.some((one) => one.boxId === holder.boxId))) throw new Refused(`${copy.code} was just put in a box. Try again.`);
  const holder = holders[0];
  if (copy.status === "out" || (holder && !BEFORE_SHIPPING.includes(holder.status))) throw new Refused(`${copy.code} is out with a member. Use check-in.`);
  return { copy, holder };
}

export type CopyMoved = Done & { undo?: { copyId: string; stamp: string } };

/** `from` is the state the person saw. `undo` is what undoCopyMove needs to take exactly this change back. */
export function moveCopy(actor: Actor, input: { copyId: string; from?: string; to: string; note: string }, database: Database = db()): Promise<CopyMoved | No> {
  return change(database, async (tx) => {
    const { copy, holder } = await lockCopy(tx, input.copyId);
    const wanted = COPY_STATUSES.find((status) => status === input.to);
    if (!wanted) throw new Refused("Choose what happened to the copy.");
    if (copy.status === wanted) return { ok: true, repeat: true, message: `${copy.code} is already ${wanted}.` };
    if (input.from !== undefined && input.from !== copy.status) throw new Refused(`Someone else changed ${copy.code}. It is ${copy.status} now. Look again before you change it.`);
    if (!COPY_MOVES[copy.status].includes(wanted)) throw new Refused(`${copy.code} is ${copy.status}, so it cannot be set to ${wanted}.`);
    // An order may still point to a copy that was set aside. Good again means: for that order, not for the next member.
    const to: CopyStatus = wanted === "available" && holder ? "reserved" : wanted;
    const note = input.note.trim().slice(0, 300) || null;
    const at = now();
    await tx.update(discCopies).set({ status: to, note, updatedAt: at }).where(eq(discCopies.id, copy.id));
    await audit(tx, { actorId: actor.id, action: "copy.changed", entity: "copy", entityId: copy.id, data: { code: copy.code, from: copy.status, to, ...(note ? { note } : {}), ...(copy.note ? { noteBefore: copy.note } : {}) } });
    const undo = { copyId: copy.id, stamp: at.toISOString() };
    if (to === "reserved") return { ok: true, message: `${copy.code} is good again. It is promised to box ${holder!.number}.`, undo };
    const swap = holder ? ` It was promised to box ${holder.number}: scan another copy when you pack it.` : "";
    return { ok: true, message: `${copy.code} is ${to === "available" ? "back on the shelf" : to}.${swap}`, undo };
  });
}
