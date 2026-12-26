import assert from "node:assert/strict";
import { after, before, beforeEach, describe, mock, test } from "node:test";
import { eq } from "drizzle-orm";
import { GET } from "../../src/app/api/search/route";
import { db } from "../../src/db";
import { discCopies, discs, titles } from "../../src/db/schema";
import { clearCatalogCache } from "../../src/lib/catalog/cache";
import { getTitle, listTitles, relatedTitles, searchTitles, shelf, suggest } from "../../src/lib/catalog/queries";
import { rebuildSearchIndex } from "../../src/lib/catalog/search-index";
import { resumeTypesense, typesense } from "../../src/lib/catalog/typesense";
import type { DiscFormat } from "../../src/lib/catalog/types";
import { parseCatalogQuery, type RawSearchParams } from "../../src/lib/catalog/url";
import { finishDatabase, migrateLoginDatabase } from "../auth/db";
import { emptyShop } from "../support/shop";

// Real films, small on purpose. `copies` is per format.
type Film = Partial<typeof titles.$inferInsert> & { slug: string; name: string; on: Partial<Record<DiscFormat, { sound?: string[]; copies: number }>> };
const FILMS: Film[] = [
  { slug: "interstellar", name: "Interstellar", year: 2014, rating: "PG-13", genres: ["Science Fiction", "Drama"], director: "Christopher Nolan", cast: ["Matthew McConaughey", "Anne Hathaway"], popularity: 900, on: { "4K UHD": { sound: ["Dolby Atmos", "HDR10"], copies: 2 }, DVD: { copies: 1 } } },
  { slug: "inception", name: "Inception", year: 2010, rating: "PG-13", genres: ["Science Fiction", "Action"], director: "Christopher Nolan", cast: ["Leonardo DiCaprio"], popularity: 950, on: { "Blu-Ray": { copies: 0 } } },
  { slug: "the-thing", name: "The Thing", year: 1982, rating: "R", genres: ["Horror", "Science Fiction"], director: "John Carpenter", cast: ["Kurt Russell"], popularity: 700, label: "Shout! Factory", on: { "4K UHD": { sound: ["HDR10"], copies: 1 } } },
  { slug: "halloween", name: "Halloween", year: 1978, rating: "R", genres: ["Horror"], director: "John Carpenter", cast: ["Jamie Lee Curtis"], popularity: 500, on: { "Blu-Ray": { copies: 1 }, DVD: { copies: 1 } } },
  { slug: "wall-e", name: "WALL·E", year: 2008, rating: "G", genres: ["Animation", "Family"], director: "Andrew Stanton", cast: ["Ben Burtt"], popularity: 800, on: { "4K UHD": { copies: 1 } } },
  { slug: "se7en", name: "Se7en", year: 1995, rating: "R", genres: ["Crime"], director: "David Fincher", cast: ["Brad Pitt", "Morgan Freeman"], popularity: 850, on: { "4K UHD": { copies: 1 } } },
  ...[1, 2].map((disc): Film => ({ slug: `fallout-s2-d${disc}`, name: "Fallout", kind: "show", year: 2025, rating: "TV-MA", genres: ["Science Fiction"], cast: ["Ella Purnell"], seriesSlug: "fallout", seasonNumber: 2, discNumber: disc, popularity: 600, on: { "4K UHD": { copies: 1 } } })),
  { slug: "soon", name: "Werwulf", year: 2026, genres: ["Horror"], director: "Robert Eggers", comingSoon: true, releaseDate: new Date("2027-03-02T00:00:00Z"), on: { "4K UHD": { copies: 0 } } },
  { slug: "hidden", name: "Hidden Interstellar", hidden: true, on: { DVD: { copies: 1 } } },
  { slug: "no-poster", name: "Interstellar Without Poster", posterKey: null, on: { DVD: { copies: 1 } } },
];
const live = Boolean(process.env.TYPESENSE_API_KEY);
const saved = { ...process.env };

const list = (section: "movies" | "shows" | "coming-soon" | "all", params: RawSearchParams = {}) => listTitles(parseCatalogQuery(section, params));
const slugs = async (...args: Parameters<typeof list>) => (await list(...args)).items.map((item) => item.slug);
const first = async (words: string) => (await suggest(words))[0]?.slug;

before(async () => {
  await migrateLoginDatabase();
  await emptyShop();
  for (const [index, { on, ...film }] of FILMS.entries()) {
    const addedAt = new Date(Date.UTC(2026, 0, 30 - index));
    const [row] = await db().insert(titles).values({ sortName: film.name.toLowerCase().replace(/^the /, ""), posterKey: `${film.slug}-00000000`, posterColor: "#222222", addedAt, ...film }).returning({ id: titles.id });
    for (const [format, { sound = [], copies }] of Object.entries(on)) {
      const [disc] = await db().insert(discs).values({ titleId: row!.id, format: format as DiscFormat, features: sound }).returning({ id: discs.id });
      if (copies) await db().insert(discCopies).values(Array.from({ length: copies }, (_, copy) => ({ discId: disc!.id, code: `${film.slug}-${format}-${copy}` })));
    }
  }
});
beforeEach(() => {
  clearCatalogCache();
  resumeTypesense();
});
after(async () => {
  await emptyShop();
  await finishDatabase();
});

describe("lists from Postgres", () => {
  test("sections hold what they should, newest first, never hidden titles or ones without a poster", async () => {
    assert.deepEqual(await slugs("movies"), ["interstellar", "inception", "the-thing", "halloween", "wall-e", "se7en"]);
    assert.deepEqual(await slugs("shows"), ["fallout-s2-d1", "fallout-s2-d2"]);
    assert.deepEqual(await slugs("coming-soon"), ["soon"]);
    assert.equal((await list("all")).total, 9);
    assert.equal(await getTitle("hidden"), null);
    assert.equal(await getTitle("no-poster"), null);
  });
  test("a page break never cuts a season", async () => {
    const page = async (number: number, pageSize: number) => (await listTitles({ ...parseCatalogQuery("all", {}), sort: "newest", pageSize, page: number })).items.map((item) => item.slug);
    assert.deepEqual(await page(1, 7), ["interstellar", "inception", "the-thing", "halloween", "wall-e", "se7en", "fallout-s2-d1", "fallout-s2-d2"]);
    assert.deepEqual(await page(2, 7), ["soon"]);
    assert.deepEqual(await page(2, 3), ["halloween", "wall-e", "se7en"]);
  });
  test("every filter, alone and together", async () => {
    const cases: [RawSearchParams, string[]][] = [
      [{ format: "dvd" }, ["interstellar", "halloween"]],
      [{ format: "dvd,blu-ray" }, ["interstellar", "inception", "halloween"]],
      [{ sound: "Dolby Atmos" }, ["interstellar"]],
      [{ genre: "Horror" }, ["the-thing", "halloween"]],
      [{ rating: "G,PG-13" }, ["interstellar", "inception", "wall-e"]],
      [{ label: "Shout! Factory" }, ["the-thing"]],
      [{ decade: "1970,1980" }, ["the-thing", "halloween"]],
      [{ genre: "Science Fiction", stock: "1" }, ["interstellar", "the-thing"]],
      [{ genre: "Horror", format: "4k", decade: "1980", rating: "R" }, ["the-thing"]],
      [{ genre: "Western" }, []],
    ];
    for (const [params, expected] of cases) assert.deepEqual(await slugs("movies", params), expected, JSON.stringify(params));
  });
  test("sorts", async () => {
    assert.deepEqual(await slugs("movies", { orderby: "name" }), ["halloween", "inception", "interstellar", "se7en", "the-thing", "wall-e"]);
    assert.deepEqual((await slugs("movies", { orderby: "year-old" })).slice(0, 2), ["halloween", "the-thing"]);
    assert.deepEqual((await slugs("movies", { orderby: "year-new" })).slice(0, 2), ["interstellar", "inception"]);
    assert.equal((await slugs("movies", { orderby: "oldest" }))[0], "se7en");
  });
  test("a filter group counts as if nothing in it was chosen, the others follow the choice", async () => {
    const { facets, total } = await list("movies", { genre: "Horror" });
    assert.equal(total, 2);
    assert.deepEqual(facets.genres.slice(0, 2).map(({ value, count }) => [value, count]), [["Science Fiction", 3], ["Horror", 2]]);
    assert.deepEqual(facets.formats.map(({ value, count }) => [value, count]), [["4K UHD", 1], ["Blu-Ray", 1], ["DVD", 1]]);
    assert.deepEqual(facets.decades.map(({ value, count }) => [value, count]), [["1980", 1], ["1970", 1]]);
    assert.deepEqual((await list("movies", { genre: "Horror", decade: "1980" })).facets.genres.map((item) => item.value), ["Horror", "Science Fiction"]);
    assert.deepEqual((await list("coming-soon")).facets.genres, [{ value: "Horror", label: "Horror", count: 1 }]);
  });
  test("each count is the number of titles a visitor gets by choosing it", async () => {
    const names = { formats: "format", features: "sound", genres: "genre", ratings: "rating", labels: "label", decades: "decade" } as const;
    const formats: Record<string, string> = { "4K UHD": "4k", "Blu-Ray": "blu-ray", DVD: "dvd" };
    for (const extra of [{}, { stock: "1" }, { s: "carpenter" }] as RawSearchParams[]) {
      const { facets } = await list("movies", extra);
      for (const [group, param] of Object.entries(names)) {
        for (const { value, count } of facets[group as keyof typeof names]) {
          assert.equal((await list("movies", { ...extra, [param]: formats[value] ?? value })).total, count, `${param}=${value} with ${JSON.stringify(extra)}`);
        }
      }
    }
  });
  test("pages: a page past the end shows the last one", async () => {
    const query = { ...parseCatalogQuery("movies", { page: "9" }), pageSize: 4 };
    const page = await listTitles(query);
    assert.deepEqual([page.page, page.pageCount, page.total, page.items.length], [2, 2, 6, 2]);
  });
  test("stock is never kept: a rented copy shows at once on lists, search and the title page", async () => {
    const before = await getTitle("the-thing");
    assert.equal(before!.discs[0]!.available, 1);
    await list("movies", { stock: "1" });
    const discId = before!.discs[0]!.discId;
    await db().update(discCopies).set({ status: "reserved" }).where(eq(discCopies.discId, discId));
    try {
      assert.equal((await getTitle("the-thing"))!.discs[0]!.available, 0);
      assert.ok(!(await slugs("movies", { stock: "1" })).includes("the-thing"));
      assert.equal((await suggest("the thing"))[0]!.discs[0]!.available, 0);
    } finally {
      await db().update(discCopies).set({ status: "available" }).where(eq(discCopies.discId, discId));
    }
  });
  test("shelves show one disc per season, and related titles never the same season", async () => {
    assert.deepEqual((await shelf({ section: "shows" })).map((item) => item.slug), ["fallout-s2-d1"]);
    assert.deepEqual((await shelf({ section: "movies", sort: "popular", limit: 2 })).map((item) => item.slug), ["inception", "interstellar"]);
    assert.deepEqual((await getTitle("fallout-s2-d1"))!.siblings.map((item) => item.slug), ["fallout-s2-d2"]);
    assert.deepEqual(await relatedTitles("fallout-s2-d1"), []);
    assert.equal((await relatedTitles("the-thing"))[0]!.slug, "halloween");
  });
});

describe("without Typesense", () => {
  const warnings: string[] = [];
  before(() => {
    mock.method(console, "warn", (line: string) => void warnings.push(line));
    Object.assign(process.env, { TYPESENSE_API_KEY: "x", TYPESENSE_HOST: "127.0.0.1", TYPESENSE_PORT: "9" });
  });
  beforeEach(() => void (warnings.length = 0));
  after(() => {
    mock.restoreAll();
    for (const name of ["TYPESENSE_API_KEY", "TYPESENSE_HOST", "TYPESENSE_PORT"]) {
      if (saved[name] === undefined) delete process.env[name];
      else process.env[name] = saved[name];
    }
  });
  test("Postgres finds names, people and labels, and one line goes to the log", async () => {
    assert.deepEqual(await slugs("all", { s: "nolan" }), ["inception", "interstellar"]);
    assert.deepEqual(await slugs("all", { s: "carpenter thing" }), ["the-thing"]);
    assert.deepEqual(await slugs("all", { s: "inter" }), ["interstellar"]);
    assert.deepEqual((await list("all", { s: "carpenter" })).facets.genres.map((item) => item.value), ["Horror", "Science Fiction"]);
    assert.equal(warnings.length, 1);
    assert.match(warnings[0]!, /Typesense is not used/);
    assert.ok(!warnings[0]!.includes("carpenter"));
  });
  test("% and _ are plain letters, and quotes do no harm", async () => {
    for (const words of ["%", "_", "' or 1=1 --", "\\"]) assert.deepEqual(await slugs("all", { s: words }), [], words);
  });
  test("GET /api/search", async () => {
    const ask = (query: string) => GET(new Request(`http://localhost/api/search${query}`));
    const answer = await ask("?s=nolan&limit=1");
    assert.equal(answer.status, 200);
    assert.match(answer.headers.get("cache-control")!, /public, max-age=10/);
    const body = (await answer.json()) as { items: { slug: string }[]; total: number };
    assert.deepEqual([body.items.map((item) => item.slug), body.total], [["inception"], 2]);
    assert.deepEqual(await (await ask("?s=")).json(), { items: [], total: 0 });
    assert.deepEqual(await (await ask("?s=zzzz")).json(), { items: [], total: 0 });
  });
});

describe("with Typesense", { skip: live ? false : "TYPESENSE_API_KEY is not set" }, () => {
  const alias = `titles_test_${process.pid}`;
  before(async () => {
    process.env.TYPESENSE_COLLECTION = alias;
    resumeTypesense();
    await rebuildSearchIndex();
  });
  after(async () => {
    const { collection_name } = (await (await typesense(`/aliases/${alias}`)).json()) as { collection_name: string };
    await typesense(`/aliases/${alias}`, { method: "DELETE" });
    await typesense(`/collections/${collection_name}`, { method: "DELETE" }, 10_000);
    process.env.TYPESENSE_COLLECTION = saved.TYPESENSE_COLLECTION;
  });

  test("typos, beginnings, people and other spellings", async () => {
    const cases = { intersteler: "interstellar", "christofer nolan": "inception", "jamie lee curtis": "halloween", hallow: "halloween", walle: "wall-e", "wall e": "wall-e", "wall-e": "wall-e", seven: "se7en", "kurt russel": "the-thing", "fallout season 2": "fallout-s2-d1", "THE THING": "the-thing" };
    for (const [words, slug] of Object.entries(cases)) assert.equal(await first(words), slug, words);
    assert.deepEqual((await searchTitles("fallout")).items.map((item) => [item.slug, item.seasonDiscs]), [["fallout-s2-d1", 2]]);
    assert.deepEqual(await searchTitles("qqqqxxxx"), { items: [], total: 0 });
  });
  test("filters, sorts and counts work on what the words found", async () => {
    assert.deepEqual(await slugs("all", { s: "nolan" }), ["inception", "interstellar"]);
    assert.deepEqual(await slugs("all", { s: "nolan", stock: "1" }), ["interstellar"]);
    assert.deepEqual(await slugs("all", { s: "carpenter", orderby: "year-old" }), ["halloween", "the-thing"]);
    assert.deepEqual(await slugs("shows", { s: "nolan" }), []);
    assert.deepEqual((await list("all", { s: "carpenter", format: "dvd" })).facets.formats.map(({ value, count }) => [value, count]), [["4K UHD", 1], ["Blu-Ray", 1], ["DVD", 1]]);
  });
  test("an old index never shows a title that was hidden since, and a new index swaps in without leftovers", async () => {
    await db().update(titles).set({ hidden: true }).where(eq(titles.slug, "halloween"));
    try {
      assert.equal((await searchTitles("halloween")).items.some((item) => item.slug === "halloween"), false);
    } finally {
      await db().update(titles).set({ hidden: false }).where(eq(titles.slug, "halloween"));
    }
    const { collection, count } = await rebuildSearchIndex();
    assert.equal(count, 9);
    assert.equal(await first("halloween"), "halloween");
    const all = (await (await typesense("/collections", {}, 5000)).json()) as { name: string }[];
    assert.deepEqual(all.map((item) => item.name).filter((name) => name.startsWith(`${alias}_`)), [collection]);
  });
});
