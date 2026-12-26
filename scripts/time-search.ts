// How fast is the catalog on the server? npm run search:time          measures the database in .env, read only
//                                     npm run search:time -- --fill 3000   fills a throwaway test database first (source .env.test-dbs)
// Prints the middle and slowest-but-5% time in ms. Fails when a fresh answer takes more than 100 ms.
import { readFile } from "node:fs/promises";
import { sql } from "drizzle-orm";
import { closeDb, db } from "../src/db";
import { discCopies, discs, titles } from "../src/db/schema";
import { clearCatalogCache } from "../src/lib/catalog/cache";
import { getTitle, listTitles, relatedTitles, searchTitles, shelf } from "../src/lib/catalog/queries";
import { rebuildSearchIndex } from "../src/lib/catalog/search-index";
import { parseCatalogQuery } from "../src/lib/catalog/url";
import { requireDisposableTarget } from "../tests/disposable-target";
import type { SourceTitle } from "./catalog-source";

const LIMIT_MS = 100;
const ROUNDS = 25;

/** Copies the real catalog until there are enough rows, each with its own address, discs and 3 copies. */
async function fill(count: number) {
  requireDisposableTarget(process.env.DATABASE_URL);
  process.env.TYPESENSE_COLLECTION = "titles_timing";
  const source = JSON.parse(await readFile("data/catalog/titles.json", "utf8")) as SourceTitle[];
  await db().execute(sql`truncate ${titles}, ${discs}, ${discCopies} cascade`);
  const rows = Array.from({ length: count }, (_, index) => {
    const item = source[index % source.length]!;
    const round = Math.floor(index / source.length);
    return {
      slug: `${item.slug}-${round}`, name: round ? `${item.name} ${round}` : item.name, sortName: item.name.toLowerCase(), kind: item.kind, year: item.year, rating: item.rating,
      genres: item.genres, director: item.director, cast: item.cast, label: item.label, synopsis: item.synopsis, posterKey: `${item.slug}-00000000`, posterColor: "#222222",
      seriesSlug: item.seriesSlug, seasonNumber: item.seasonNumber, discNumber: item.discNumber, comingSoon: item.comingSoon === true, popularity: item.popularity ?? 0, formats: item.formats,
    };
  });
  for (let start = 0; start < rows.length; start += 500) {
    const part = rows.slice(start, start + 500);
    const saved = await db().insert(titles).values(part.map(({ formats: _formats, ...row }) => row)).returning({ id: titles.id });
    const made = await db().insert(discs).values(part.flatMap((row, index) => row.formats.map((disc) => ({ titleId: saved[index]!.id, format: disc.format as "DVD", features: disc.features ?? [] })))).returning({ id: discs.id });
    await db().insert(discCopies).values(made.flatMap(({ id }) => [1, 2, 3].map((copy) => ({ discId: id, code: `${id}-${copy}` }))));
  }
  await db().execute(sql`analyze`);
  if (process.env.TYPESENSE_API_KEY) await rebuildSearchIndex();
}

async function measure(name: string, work: () => Promise<unknown>, fresh: boolean): Promise<boolean> {
  const times: number[] = [];
  for (let round = 0; round < ROUNDS; round += 1) {
    if (fresh) clearCatalogCache();
    const start = performance.now();
    await work();
    times.push(performance.now() - start);
  }
  times.sort((a, b) => a - b);
  const at = (part: number) => times[Math.floor(times.length * part)]!;
  console.log(`${name.padEnd(44)} ${at(0.5).toFixed(1).padStart(7)} ${at(0.95).toFixed(1).padStart(7)}`);
  return !fresh || at(0.95) <= LIMIT_MS;
}

async function main() {
  const wanted = process.argv.indexOf("--fill");
  if (wanted > 0) await fill(Number(process.argv[wanted + 1]));
  const [{ count }] = await db().select({ count: sql<number>`count(*)`.mapWith(Number) }).from(titles) as [{ count: number }];
  console.log(`${count} titles, Typesense ${process.env.TYPESENSE_API_KEY ? "on" : "off"}\n${"".padEnd(44)}  middle     95%`);
  const list = (section: "movies" | "shows" | "all", params: Record<string, string>) => () => listTitles(parseCatalogQuery(section, params));
  const slug = (await shelf({ section: "movies", limit: 1 }))[0]!.slug;
  await searchTitles("warm up");
  const checks: [string, () => Promise<unknown>][] = [
    ["movies, first page with all counts", list("movies", {})],
    ["movies, 4K horror of the 80s in stock", list("movies", { format: "4k", genre: "Horror", decade: "1980", stock: "1" })],
    ["movies by name, page 5", list("movies", { orderby: "name", page: "5" })],
    ["search page 'intersteler'", list("all", { s: "intersteler" })],
    ["search page 'the' (many hits)", list("all", { s: "the" })],
    ["live search 'godfa'", () => searchTitles("godfa")],
    ["live search 'christofer nolan'", () => searchTitles("christofer nolan")],
    ["home shelf", () => shelf({ section: "movies", sort: "popular" })],
    ["title page", () => getTitle(slug)],
    ["related titles", () => relatedTitles(slug)],
  ];
  let good = true;
  for (const [name, work] of checks) good = (await measure(name, work, true)) && good;
  console.log("With the half-minute memory:");
  await measure(checks[0]![0], checks[0]![1], false);
  await measure(checks[7]![0], checks[7]![1], false);
  const start = performance.now();
  await Promise.all(Array.from({ length: 50 }, (_, index) => checks[index % checks.length]![1]()));
  console.log(`50 visitors at the same moment: ${(performance.now() - start).toFixed(0)} ms for all`);
  if (!good) throw new Error(`Slower than ${LIMIT_MS} ms.`);
}

main()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(closeDb);
