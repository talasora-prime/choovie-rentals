// The search index is a copy of Postgres. rebuildSearchIndex makes a new one and points the alias at it, so visitors never see a half-filled one.
// titleChanged writes one title after a change by staff, and repairSearchIndex puts right what could not be written then.
import { and, desc, eq, isNotNull } from "drizzle-orm";
import { db } from "@/db";
import { titles } from "@/db/schema";
import { clearCatalogCache } from "./cache";
import { plainName } from "./text";
import { collectionAlias, resumeTypesense, typesense, typesenseReady } from "./typesense";

const SLOW = 30_000;
/** Staff wait for this one after a click. */
const QUICK = 2_000;

const schema = (name: string) => ({
  name,
  token_separators: ["-", ":", ".", "/"],
  fields: [
    { name: "slug", type: "string", index: false, optional: true },
    { name: "name", type: "string" },
    { name: "plain", type: "string[]" },
    { name: "director", type: "string", optional: true },
    { name: "cast", type: "string[]" },
    { name: "label", type: "string", optional: true },
    { name: "genres", type: "string[]" },
    { name: "popularity", type: "int32" },
    { name: "disc_order", type: "int32" },
  ],
});

/** Names people say or type differently from the cover. */
const SPOKEN: Record<string, string> = { se7en: "seven", "8 1 2": "eight and a half", "le samourai": "the samurai", "wall e": "wally", goodfellas: "good fellas" };

/** Spellings people type: "walle" and "wall e", "season 2 disc 1". */
function plainForms(row: Row): string[] {
  const plain = plainName(row.name);
  const season = row.seasonNumber === null ? "" : `${plain} season ${row.seasonNumber}${row.discNumber === null ? "" : ` disc ${row.discNumber}`}`;
  return [...new Set([plain, plain.replaceAll(" ", ""), season, SPOKEN[plain] ?? ""])].filter(Boolean);
}

async function must(response: Promise<Response>, what: string): Promise<Response> {
  const answer = await response;
  if (!answer.ok) throw new Error(`Typesense could not ${what} (${answer.status}: ${(await answer.text()).slice(0, 200)})`);
  return answer;
}

type Row = typeof titles.$inferSelect;
type SearchDocument = Record<string, unknown> & { id: string };

/** What the search looks through. Year, formats, stock and coming soon are not here: every search reads them from Postgres. */
const toDocument = (row: Row): SearchDocument => ({
  id: row.slug,
  slug: row.slug,
  name: row.name,
  plain: plainForms(row),
  ...(row.director ? { director: row.director } : {}),
  cast: row.cast,
  ...(row.label ? { label: row.label } : {}),
  genres: row.genres,
  popularity: row.popularity,
  disc_order: (row.seasonNumber ?? 0) * 100 + (row.discNumber ?? 0),
});

const inShop = and(eq(titles.hidden, false), isNotNull(titles.posterKey));

async function write(collection: string, documents: SearchDocument[], timeoutMs = SLOW): Promise<void> {
  if (!documents.length) return;
  const body = documents.map((document) => JSON.stringify(document)).join("\n");
  const answer = await must(typesense(`/collections/${collection}/documents/import?action=upsert`, { method: "POST", body }, timeoutMs), "load the titles");
  const failed = (await answer.text()).split("\n").filter((line) => !line.includes('"success":true')).length;
  if (failed) throw new Error(`Typesense refused ${failed} of ${documents.length} titles`);
}

async function remove(slug: string, timeoutMs = SLOW): Promise<void> {
  const answer = await typesense(`/collections/${collectionAlias()}/documents/${encodeURIComponent(slug)}`, { method: "DELETE" }, timeoutMs);
  if (answer.status !== 404) await must(Promise.resolve(answer), "remove a title");
}

/**
 * Call after a change that visitors should see at once: hidden, shown or edited. Never throws, because the change itself is saved.
 * When the search server is away, repairSearchIndex writes the title within minutes.
 */
export async function titleChanged(titleId: string): Promise<void> {
  clearCatalogCache();
  if (!typesenseReady()) return;
  try {
    // Read again, so the newest facts win when two people save at the same moment.
    const [row] = await db().select().from(titles).where(eq(titles.id, titleId));
    if (!row) return;
    if (row.hidden || !row.posterKey) await remove(row.slug, QUICK);
    else await write(collectionAlias(), [toDocument(row)], QUICK);
  } catch (error) {
    console.warn(`Search: a changed title waits for the next repair (${error instanceof Error ? error.message : "no answer"}).`);
  }
}

const sameDocument = (a: SearchDocument, b: SearchDocument | undefined) =>
  b !== undefined && [...new Set([...Object.keys(a), ...Object.keys(b)])].every((key) => JSON.stringify(a[key]) === JSON.stringify(b[key]));

/** Compares the index with the shop and corrects every difference. Answers how many titles it corrected. A lost index is built again. */
export async function repairSearchIndex(): Promise<number> {
  if (!typesenseReady()) return 0;
  const answer = await typesense(`/collections/${collectionAlias()}/documents/export`, {}, SLOW);
  if (answer.status === 404) return (await rebuildSearchIndex()).count;
  const lines = (await (await must(Promise.resolve(answer), "read the index")).text()).split("\n").filter(Boolean);
  const there = new Map(lines.map((line) => JSON.parse(line) as SearchDocument).map((document) => [document.id, document]));
  const wanted = (await db().select().from(titles).where(inShop)).map(toDocument);
  const changed = wanted.filter((document) => !sameDocument(document, there.get(document.id)));
  for (const { id } of wanted) there.delete(id);
  await write(collectionAlias(), changed);
  for (const slug of there.keys()) await remove(slug);
  return changed.length + there.size;
}

/** Safe to repeat and to run on a live site. Returns the number of titles in the new index. */
export async function rebuildSearchIndex(): Promise<{ collection: string; count: number }> {
  const alias = collectionAlias();
  // Typesense puts the last one written first when two titles are equal, so every new index answers in the same order.
  const rows = await db().select().from(titles).where(inShop).orderBy(desc(titles.slug));
  const collection = `${alias}_${Date.now()}`;
  await must(typesense("/collections", { method: "POST", body: JSON.stringify(schema(collection)) }, SLOW), "make the collection");
  try {
    await write(collection, rows.map(toDocument));
    // The first team's index was a plain collection with the alias's name. It would hide the alias, and it only held sample titles.
    const old = await typesense(`/collections/${alias}`, {}, SLOW);
    if (old.ok && ((await old.json()) as { name: string }).name === alias) await must(typesense(`/collections/${alias}`, { method: "DELETE" }, SLOW), "remove the first index");
    await must(typesense(`/aliases/${alias}`, { method: "PUT", body: JSON.stringify({ collection_name: collection }) }, SLOW), "switch the alias");
  } catch (error) {
    await typesense(`/collections/${collection}`, { method: "DELETE" }, SLOW).catch(() => null);
    throw error;
  }
  const all = (await (await must(typesense("/collections?exclude_fields=fields", {}, SLOW), "list collections")).json()) as { name: string }[];
  const older = all.filter(({ name }) => name !== collection && name.startsWith(`${alias}_`) && /^\d{13}$/.test(name.slice(alias.length + 1)));
  await Promise.all(older.map(({ name }) => typesense(`/collections/${name}`, { method: "DELETE" }, SLOW)));
  resumeTypesense();
  return { collection, count: rows.length };
}
