import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { after, before, describe, test } from "node:test";
import { eq } from "drizzle-orm";
import { NextRequest } from "next/server";
import type { SourceTitle } from "../../scripts/catalog-source";
import { db } from "../../src/db";
import { titles } from "../../src/db/schema";
import { clearCatalogCache } from "../../src/lib/catalog/cache";
import { findOldLink, linkIndex, wordsOfLink, type LinkTitle } from "../../src/lib/catalog/old-links";
import { proxy } from "../../src/proxy";
import { finishDatabase, migrateLoginDatabase } from "../auth/db";
import { addDisc, emptyShop } from "../support/shop";

const catalog = (JSON.parse(readFileSync("data/catalog/titles.json", "utf8")) as SourceTitle[]).map(
  ({ slug, name, kind, year, seasonNumber = null, discNumber = null }): LinkTitle => ({ slug, name, kind, year, seasonNumber, discNumber, listed: true }),
);
const ours = linkIndex(catalog);
const film = (slug: string, name: string, year: number): LinkTitle => ({ slug, name, kind: "movie", year, seasonNumber: null, discNumber: null, listed: true });
const show = (slug: string, name: string, seasonNumber: number, discNumber: number): LinkTitle => ({ slug, name, kind: "show", year: 2020, seasonNumber, discNumber, listed: true });

test("the title links on the old home page (seen 2026-12-26) all lead to their title", () => {
  const same = ["project-hail-mary", "hoppers", "avatar-fire-and-ash", "zootopia-2", "predator-badlands", "wicked-for-good", "five-nights-at-freddys-2", "now-you-see-me-now-you-dont", "tron-ares", "spider-man-brand-new-day", "cobra-kai-s6-d3"];
  for (const slug of same) assert.ok(ours.slugs.has(slug), slug);
  const moved = {
    "project-hail-mary-imax-aspect-ratio": "project-hail-mary", "one-battler-after-another": "one-battle-after-another", "fallout-season-two-disc-1": "fallout-s2-d1",
    "it-welcome-to-derry": "it-welcome-to-derry-s1-d1", "downton-abbey-season-1-disc-1": "downton-abbey-s1-d1", "curb-your-enthusiasm-season-1-disc-1": "curb-your-enthusiasm-s1-d1",
    "the-alfred-hitchcock-hour-season-1-episodes-1-4": "the-alfred-hitchcock-hour-s1-d1", "the-last-of-us-the-complete-second-season-season-2-disc-1": "the-last-of-us-s2-d1", "the-mandalorian-season-3-disc-1": "the-mandalorian-s3-d1",
  };
  for (const [from, to] of Object.entries(moved)) assert.equal(findOldLink(from, ours), to, from);
});

test("seasons, discs, formats, years, numbers and small slips", () => {
  const moved = {
    "fallout-2nd-season-disc-two-4k": "fallout-s2-d2", "fallout-s2-d3-blu-ray": "fallout-s2-d3", "chernobyl-disc-2": "chernobyl-s1-d2", "made-4k-ultra-hd": "made", "made-2001-dvd": "made",
    "mortal-kombat-2": "mortal-kombat-ii", "the-godfather-part-two": "the-godfather-part-ii", "dune-1984-blu-ray": "dune-1984", "dune-2021": "dune", walle: "wall-e", "MADE-4K": "made",
  };
  for (const [from, to] of Object.entries(moved)) assert.equal(findOldLink(from, ours), to, from);
});

test("a doubtful address is never redirected", () => {
  const few = linkIndex([
    film("toy-story", "Toy Story", 1995), film("the-batman", "The Batman", 2022), film("the-suicide-squad", "The Suicide Squad", 2021), film("predator", "Predator", 1987), film("wonder-woman", "Wonder Woman", 2017),
    film("the-fast-and-the-furious", "The Fast and the Furious", 2001), film("oceans-eleven", "Ocean's Eleven", 2001), film("frankenstein", "Frankenstein", 2025), film("frankenstein-1931", "Frankenstein", 1931),
    film("night-of-the-monsters", "Night of the Monsters", 2002), show("the-wire-s1-d1", "The Wire", 1, 1), show("the-wire-s2-d1", "The Wire", 2, 1), { ...film("made", "Made", 2001), listed: false },
  ]);
  const doubtful = [
    "toy-story-2", "toy-story-3-4k", "batman", "suicide-squad", "predators", "wonder-woman-1984", "fast-and-furious", "oceans-twelve", "frankenstein-4k", "frankenstein-1994", "night-of-the-monster",
    "the-wire", "the-wire-disc-1", "the-wire-season-3-disc-1", "the-wire-season-1-disc-9", "the-wire-season-1-season-2-disc-1", "the-wire-season-1-episodes-5-8", "made-4k", "4k", "", "-", "x".repeat(5000), "%F0%9F%98%80",
  ];
  for (const slug of doubtful) assert.equal(findOldLink(slug, few), null, slug.slice(0, 60));
});

test("no title of ours is ever reached by the name or the year of another", () => {
  for (const title of catalog) {
    const name = title.name.normalize("NFKD").replace(/\p{M}|['’.*]/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    const old = title.kind === "movie" ? `${name}-${title.year}-blu-ray` : `${name}-season-${title.seasonNumber}-disc-${title.discNumber}`;
    const found = findOldLink(old, ours);
    assert.ok(found === title.slug || found === null, `${old} went to ${found}`);
  }
});

test("the search field gets the name only", () => {
  assert.equal(wordsOfLink("cobra-kai-season-9-disc-3-4k"), "cobra kai");
  assert.equal(wordsOfLink("the-last-of-us-the-complete-ninth-season"), "the last of us");
  assert.equal(wordsOfLink("some-lost-film-1987-blu-ray"), "some lost film");
  assert.equal(wordsOfLink("1917"), "1917");
});

describe("through the proxy", () => {
  before(async () => {
    await migrateLoginDatabase();
    await emptyShop();
    await addDisc({ slug: "one-battle-after-another", name: "One Battle After Another", year: 2025, posterKey: "x" });
    await addDisc({ slug: "secret", name: "A Very Secret Film", year: 2025, posterKey: "x", hidden: true });
    clearCatalogCache();
  });
  after(async () => {
    await emptyShop();
    await finishDatabase();
  });
  const ask = async (path: string) => {
    const response = await proxy(new NextRequest(`http://localhost${path}`));
    return { status: response.status, to: response.headers.get("location")?.replace("http://localhost", ""), words: decodeURIComponent(response.headers.get("x-middleware-request-x-old-title") ?? "") };
  };

  test("one permanent redirect, also with a last slash, a cart link and a query", async () => {
    const to = "/product/one-battle-after-another";
    assert.deepEqual(await ask("/product/one-battler-after-another/"), { status: 308, to, words: "" });
    assert.equal((await ask("/product/one-battler-after-another/?add-to-cart=12&quantity=1")).to, to);
    assert.equal((await ask("/product/one-battler-after-another?utm_source=mail")).to, `${to}?utm_source=mail`);
    assert.deepEqual(await ask(to), { status: 200, to: undefined, words: "" });
  });
  test("an unknown title gets the page with its name, a hidden one is not given away", async () => {
    assert.deepEqual(await ask("/product/some-lost-film-dvd"), { status: 200, to: undefined, words: "some lost film" });
    assert.equal((await ask("/product/a-very-secret-film-4k")).to, undefined);
    assert.equal((await ask("/product/%")).status, 200);
  });
  test("a title that staff added a moment ago wins over a similar one", async () => {
    await ask("/product/one-battle-after-another");
    await db().insert(titles).values({ slug: "one-battle-after-anothr", name: "Another Film" });
    try {
      assert.equal((await ask("/product/one-battle-after-anothr")).status, 200);
    } finally {
      await db().delete(titles).where(eq(titles.slug, "one-battle-after-anothr"));
    }
  });
});
