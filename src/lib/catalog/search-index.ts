// Builds the search index from Postgres into a new collection, then points the alias at it. Visitors never see a half-filled index.
import { and, eq, isNotNull } from "drizzle-orm";
import { db } from "@/db";
import { titles } from "@/db/schema";
import { plainName } from "./text";
import { collectionAlias, resumeTypesense, typesense } from "./typesense";

const SLOW = 30_000;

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
function plainForms(row: typeof titles.$inferSelect): string[] {
  const plain = plainName(row.name);
  const season = row.seasonNumber === null ? "" : `${plain} season ${row.seasonNumber}${row.discNumber === null ? "" : ` disc ${row.discNumber}`}`;
  return [...new Set([plain, plain.replaceAll(" ", ""), season, SPOKEN[plain] ?? ""])].filter(Boolean);
}

async function must(response: Promise<Response>, what: string): Promise<Response> {
  const answer = await response;
  if (!answer.ok) throw new Error(`Typesense could not ${what} (${answer.status}: ${(await answer.text()).slice(0, 200)})`);
  return answer;
}

/** Safe to repeat and to run on a live site. Returns the number of titles in the new index. */
export async function rebuildSearchIndex(): Promise<{ collection: string; count: number }> {
  const alias = collectionAlias();
  const rows = await db().select().from(titles).where(and(eq(titles.hidden, false), isNotNull(titles.posterKey)));
  const collection = `${alias}_${Date.now()}`;
  await must(typesense("/collections", { method: "POST", body: JSON.stringify(schema(collection)) }, SLOW), "make the collection");
  try {
    if (rows.length) {
      const lines = rows.map((row) =>
        JSON.stringify({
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
        }),
      );
      const answer = await must(typesense(`/collections/${collection}/documents/import?action=create`, { method: "POST", body: lines.join("\n") }, SLOW), "load the titles");
      const failed = (await answer.text()).split("\n").filter((line) => !line.includes('"success":true')).length;
      if (failed) throw new Error(`Typesense refused ${failed} of ${rows.length} titles`);
    }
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
