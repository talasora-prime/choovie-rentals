import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import type { SourceTitle } from "../../scripts/catalog-source";
import { clearCatalogCache, remember } from "../../src/lib/catalog/cache";
import { catalogSearch, parseCatalogQuery } from "../../src/lib/catalog/url";

const roundTrip = (address: string, section: "movies" | "all" = "movies") => {
  const params = Object.fromEntries(new URLSearchParams(address));
  return catalogSearch(parseCatalogQuery(section, params), params.view === "list" ? "list" : "grid");
};

test("every filter, sort, page and view survives a round trip", () => {
  const address = "?s=the+thing&format=4k,blu-ray,3d,dvd&sound=Dolby+Atmos,HDR10&genre=Science+Fiction,Horror&rating=R,PG-13&label=Criterion&decade=1980,1990&stock=1&orderby=year-old&page=3&view=list";
  assert.equal(roundTrip(address), address);
});
test("defaults are left out, and best match is the default only while searching", () => {
  assert.equal(roundTrip("?orderby=newest&page=1"), "");
  assert.equal(roundTrip("?orderby=match"), "");
  assert.equal(roundTrip("?s=heat&orderby=match", "all"), "?s=heat");
  assert.equal(roundTrip("?s=heat&orderby=newest", "all"), "?s=heat&orderby=newest");
  assert.equal(parseCatalogQuery("coming-soon", {}).sort, "release");
});
test("nonsense from the address bar is harmless", () => {
  const query = parseCatalogQuery("movies", { page: "-4", decade: "abc,1985,1990", format: "vhs", orderby: "drop table", s: ["a".repeat(500), "b"], genre: Array(80).fill(0).map((_, index) => `g${index}`) });
  assert.deepEqual([query.page, query.decades, query.formats, query.sort, query.q.length, query.genres.length], [1, [1990], [], "match", 100, 30]);
});
test("no filter value of our catalog holds a comma, which separates choices in the address", () => {
  const titles = JSON.parse(readFileSync("data/catalog/titles.json", "utf8")) as SourceTitle[];
  const values = titles.flatMap((item) => [...item.genres, item.rating ?? "", item.label ?? "", ...item.formats.flatMap((disc) => disc.features ?? [])]);
  assert.deepEqual(values.filter((value) => value.includes(",")), []);
});

test("the shared memory asks once, forgets on demand and never keeps an error", async () => {
  let asked = 0;
  const load = async () => (asked += 1);
  assert.deepEqual(await Promise.all([remember("k", 60, load), remember("k", 60, load)]), [1, 1]);
  clearCatalogCache();
  assert.equal(await remember("k", 60, load), 2);
  assert.equal(await remember("short", 0, load), 3);
  assert.equal(await remember("short", 0, load), 4);
  await assert.rejects(remember("bad", 60, () => Promise.reject(new Error("down"))));
  assert.equal(await remember("bad", 60, async () => "up"), "up");
});
