// What everybody can reach without an account: private answers must not be kept on the way, and odd addresses must not break anything.
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import nextConfig from "../../next.config";
import { GET as cartGet } from "../../src/app/api/cart/route";
import { GET as queueGet } from "../../src/app/api/queue/route";
import { setSessionMemberForTests } from "../../src/lib/account/member";
import { listTitles } from "../../src/lib/catalog/queries";
import { matchingSlugs, resumeTypesense } from "../../src/lib/catalog/typesense";
import { parseCatalogQuery } from "../../src/lib/catalog/url";
import { emptyEverything, finish, migrateTestDatabase, person } from "../staff/fixtures";

const realFetch = globalThis.fetch;
const key = process.env.TYPESENSE_API_KEY;
before(migrateTestDatabase);
beforeEach(async () => { await emptyEverything(); resumeTypesense(); });
after(async () => {
  setSessionMemberForTests(undefined);
  globalThis.fetch = realFetch;
  if (key === undefined) delete process.env.TYPESENSE_API_KEY; else process.env.TYPESENSE_API_KEY = key;
  await finish();
});

test("the cart and the queue of a member are never kept by a browser or a cache on the way", async () => {
  for (const member of [null, (await person()).id]) {
    setSessionMemberForTests(member);
    for (const answer of [await cartGet(), await queueGet()]) assert.equal(answer.headers.get("cache-control"), "private, no-store");
  }
});

test("a NUL in a catalog address is dropped, and does not end in a database error", async () => {
  delete process.env.TYPESENSE_API_KEY;
  for (const name of ["genre", "rating", "sound", "label", "decade", "format", "s", "page", "orderby"]) {
    const query = parseCatalogQuery("movies", { [name]: ["Dra\u0000ma", "\u0000"] });
    assert.ok(!JSON.stringify(query).includes("\\u0000"), name);
    await assert.doesNotReject(listTitles(query), name);
  }
});

test("a search cut in the middle of an emoji does not switch the search server off for everybody", async () => {
  process.env.TYPESENSE_API_KEY = "test-only";
  let asked = 0;
  // Like the real server: half a character is a 400.
  globalThis.fetch = async (_url, init) => {
    asked += 1;
    if (/\\ud[89a-f]/i.test(String(init?.body))) return new Response("{}", { status: 400 });
    return Response.json({ results: [{ found: 1, out_of: 1, hits: [{ document: { slug: "alien" } }] }] });
  };
  const { q } = parseCatalogQuery("all", { s: `${"a".repeat(99)}😀` });
  assert.deepEqual(await matchingSlugs(q), ["alien"]);
  assert.deepEqual(await matchingSlugs("alien"), ["alien"]);
  assert.equal(asked, 2);
});

test("the picture resizer of Next.js is closed: the site makes its own sizes", () => {
  assert.equal(nextConfig.images?.unoptimized, true);
});
