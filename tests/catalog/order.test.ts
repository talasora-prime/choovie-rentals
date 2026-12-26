// Every sort, over all pages: the discs of a season side by side and in order, no title twice and none left out.
import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";
import { sql } from "drizzle-orm";
import { db } from "../../src/db";
import { titles } from "../../src/db/schema";
import { clearCatalogCache } from "../../src/lib/catalog/cache";
import { keepSeasons, listTitles, searchTitles } from "../../src/lib/catalog/queries";
import { rebuildSearchIndex } from "../../src/lib/catalog/search-index";
import type { CatalogQuery, CatalogSort } from "../../src/lib/catalog/types";
import { parseCatalogQuery } from "../../src/lib/catalog/url";
import { finishDatabase, migrateLoginDatabase } from "../auth/db";
import { leaveSearchServer, noSearchServer, useSearchServer } from "../support/search";
import { emptyShop } from "../support/shop";

const SORTS: CatalogSort[] = ["match", "newest", "oldest", "name", "year-new", "year-old", "release"];
const SHOWS = ["galaxy", "galaxy-1978", "zebra"];
const FILMS = 9;
const COUNT = SHOWS.length * 2 * 4 + FILMS;

/** Every page of a list, one after the other, as a visitor opens them. */
async function walk(query: CatalogQuery, pageSize: number): Promise<string[]> {
  const slugs: string[] = [];
  for (let page = 1, last = 1; page <= last; page += 1) {
    const list = await listTitles({ ...query, page, pageSize });
    last = list.pageCount;
    slugs.push(...list.items.map((item) => item.slug));
  }
  return slugs;
}
/** Seasons in the order they appear, each with its disc numbers. A season that is torn apart appears twice. */
function seasons(slugs: string[]): string[] {
  const runs: string[] = [];
  let last = "";
  for (const slug of slugs) {
    const [, season, disc] = /^(.*-s\d)-d(\d)$/.exec(slug) ?? [];
    if (season && season === last) runs[runs.length - 1] += disc;
    else if (season) runs.push(`${season}:${disc}`);
    last = season ?? "";
  }
  return runs;
}
async function checkEverySort(section: "all" | "shows" | "movies", words = "", sorts = SORTS) {
  for (const sort of sorts) {
    const query = { ...parseCatalogQuery(section, { s: words }), sort };
    const whole = await walk(query, 96);
    const wanted = { all: COUNT, shows: COUNT - FILMS, movies: FILMS }[section];
    assert.deepEqual([whole.length, new Set(whole).size], [wanted, wanted], `${section}, ${sort}`);
    if (section !== "movies") {
      const wrong = seasons(whole).filter((run) => !run.endsWith(":1234"));
      assert.deepEqual([wrong, seasons(whole).length], [[], SHOWS.length * 2], `${section}, ${sort}`);
    }
    for (const size of [1, 5]) assert.deepEqual(await walk(query, size), whole, `${section}, ${sort}, ${size} on a page`);
  }
}

before(async () => {
  await migrateLoginDatabase();
  await emptyShop();
  // Two shows with one name, equal years and popularity, and every disc added at another time, some in the wrong order.
  const discs = SHOWS.flatMap((show, s) =>
    [1, 2].flatMap((season) =>
      [3, 1, 4, 2].map((disc, turn) => ({
        slug: `${show}-s${season}-d${disc}`, name: show === "zebra" ? "Zebra" : "Galaxy", sortName: show === "zebra" ? "zebra" : "galaxy", kind: "show" as const,
        seriesSlug: show, seasonNumber: season, discNumber: disc, year: 2020, popularity: 5, addedAt: new Date(Date.UTC(2026, 0, 1 + turn * 7 + s * 2 + season)),
        // Only one disc has a guest, so the search server likes it better.
        cast: disc === 3 ? ["Galaxy Guest"] : [],
      })),
    ),
  );
  // Films that are equal in everything but their address.
  const films = Array.from({ length: FILMS }, (_, i) => ({ slug: `galaxy-film-${(i * 4) % FILMS}`, name: "Galaxy", sortName: "galaxy", year: 2020, popularity: 5, addedAt: new Date("2026-01-05T00:00:00Z") }));
  await db().insert(titles).values([...discs, ...films].map((row) => ({ ...row, director: "Mostow", genres: ["Drama"], posterKey: `${row.slug}-00000000` })));
});
beforeEach(clearCatalogCache);
after(async () => {
  await emptyShop();
  await finishDatabase();
});

test("every sort, without words", async () => {
  for (const section of ["all", "shows", "movies"] as const) await checkEverySort(section);
});

test("equal films come in the order of their address, also after their rows were written again", async () => {
  const wanted = Array.from({ length: FILMS }, (_, i) => `galaxy-film-${i}`);
  for (const sort of SORTS) assert.deepEqual(await walk({ ...parseCatalogQuery("movies", {}), sort }, 2), wanted, sort);
  // Postgres returns changed rows from another place, which is how pages came to repeat a title.
  await db().update(titles).set({ synopsis: "New." }).where(sql`${titles.slug} in ('galaxy-film-2', 'galaxy-film-5')`);
  for (const sort of SORTS) assert.deepEqual(await walk({ ...parseCatalogQuery("movies", {}), sort }, 2), wanted, sort);
});

test("every sort of a search that Postgres answers", () => checkEverySort("all", "mostow"));

test("the search server's order stays, only seasons are kept together", () => {
  const places: Parameters<typeof keepSeasons>[1] = [["a1", "a/1", 1], ["a2", "a/1", 2], ["a3", "a/1", 3], ["b1", "b/1", 1], ["b2", "b/1", 2], ["film", "film/", null]];
  const found = ["film", "a3", "b2", "gone", "a1", "b1", "a2"];
  assert.deepEqual(keepSeasons(found, places), ["film", "a1", "a2", "a3", "b1", "b2"]);
});

describe("with the search server", { skip: noSearchServer }, () => {
  before(useSearchServer);
  after(leaveSearchServer);
  test("every sort of a search, also when a new index is made between two pages", async () => {
    await checkEverySort("all", "mostow");
    await checkEverySort("all", "mostw", ["match"]); // A typo: only the search server can answer.
    const query = { ...parseCatalogQuery("all", { s: "mostow" }), sort: "match" as const, pageSize: 7 };
    const first = (await listTitles(query)).items.map((item) => item.slug);
    await rebuildSearchIndex();
    const second = (await listTitles({ ...query, page: 2 })).items.map((item) => item.slug);
    assert.deepEqual([...first, ...second], (await walk(query, 96)).slice(0, 14));
  });
  test("one disc is still found by its number", async () => {
    assert.equal((await listTitles({ ...parseCatalogQuery("shows", { s: "zebra season 2 disc 3" }), sort: "match" })).items[0]?.slug, "zebra-s2-d3");
    assert.equal((await searchTitles("zebra")).items[0]?.slug, "zebra-s1-d1");
  });
});
