import { beforeEach, describe, expect, it } from "vitest";
import { CatalogError, ensureTitlesIndexed, findTitles, planTitleFieldUpgrade, titlesCollection } from "../lib/search";
import { movieHref, pageMovies, readMovieQuery, type MovieQuery } from "../components/catalog/browse";
import type { Title } from "../lib/catalog";

type Hit = {
  document: {
    slug: string;
    name: string;
    kind: string;
    year: number;
    comingSoon?: boolean;
    releaseDate?: string;
    formats?: string[];
    sound?: string;
    boutique?: string;
  };
};

function fakeClient(options: {
  documents?: number;
  missing?: boolean;
  createStatus?: number;
  hits?: Hit[];
  found?: number;
  fields?: Array<{ name: string; type?: string; sort?: boolean; facet?: boolean; optional?: boolean; locale?: string }>;
  updateStatus?: number;
  importFailure?: boolean;
}) {
  const calls: string[] = [];
  const imported: unknown[] = [];
  const searches: Record<string, unknown>[] = [];
  const updates: Array<{ fields: Array<{ name: string; sort?: boolean; drop?: boolean }> }> = [];
  const client = {
    collections(name?: string) {
      if (!name) {
        return {
          async create(schema: { name: string }) {
            calls.push(`create:${schema.name}`);
            if (options.createStatus) {
              const error = new Error("exists") as Error & { httpStatus?: number };
              error.httpStatus = options.createStatus;
              throw error;
            }
          },
        };
      }
      return {
        async retrieve() {
          calls.push(`retrieve:${name}`);
          if (options.missing) {
            const error = new Error("missing") as Error & { httpStatus?: number };
            error.httpStatus = 404;
            throw error;
          }
          return {
            num_documents: options.documents ?? 0,
            fields: options.fields ?? [
              { name: "slug", type: "string", sort: true },
              { name: "name", type: "string", sort: true },
              { name: "year" },
              { name: "formats" },
              { name: "genres" },
              { name: "rating" },
              { name: "comingSoon" },
              { name: "releaseDate" },
              { name: "releaseOrdinal" },
            ],
          };
        },
        async update(schema: { fields: Array<{ name: string; sort?: boolean; drop?: boolean }> }) {
          updates.push(schema);
          calls.push(`update:${schema.fields.map((field) => field.name).join(",")}`);
          if (options.updateStatus) throw Object.assign(new Error("upgrade failed"), { httpStatus: options.updateStatus });
          for (const field of schema.fields) {
            const existing = options.fields?.find((item) => item.name === field.name);
            if (existing && !field.drop && field.sort === true) existing.sort = true;
          }
        },
        documents() {
          return {
            async import(docs: unknown[]) {
              calls.push(`import:${name}`);
              imported.push(...docs);
              return docs.map(() => ({ success: !options.importFailure }));
            },
            async search(params: Record<string, unknown>) {
              calls.push(`search:${name}`);
              searches.push(params);
              return { found: options.found ?? options.hits?.length ?? 0, hits: options.hits ?? [] };
            },
          };
        },
      };
    },
  };
  return { client, calls, imported, searches, updates };
}

beforeEach(() => {
  delete process.env.TYPESENSE_API_KEY;
});

describe("the first team's pages next to the new index", () => {
  it("show their own list and never ask the new index", async () => {
    const before = process.env.TYPESENSE_API_KEY;
    process.env.TYPESENSE_API_KEY = "x";
    try {
      const { client, searches } = fakeClient({ documents: 586, fields: [{ name: "name" }, { name: "plain" }, { name: "popularity" }] });
      const { items, total } = await findTitles("", undefined, 250, client as never, "movies", { orderby: "newest" });
      expect(total).toBeGreaterThan(0);
      expect(items.every((item) => item.kind === "movie")).toBe(true);
      expect(searches).toEqual([]);
    } finally {
      if (before === undefined) delete process.env.TYPESENSE_API_KEY;
      else process.env.TYPESENSE_API_KEY = before;
    }
  });
});

describe("ensureTitlesIndexed", () => {
  it("leaves a collection that already has documents", async () => {
    const { client, calls } = fakeClient({ documents: 12 });
    const result = await ensureTitlesIndexed(client as never);
    expect(result).toBe("ready");
    expect(calls).toEqual([`retrieve:${titlesCollection.name}`]);
  });

  it("adds missing fields without replacing populated collection documents", async () => {
    const { client, calls, imported } = fakeClient({ documents: 12, fields: [{ name: "slug", sort: true }, { name: "comingSoon" }] });
    expect(await ensureTitlesIndexed(client as never)).toBe("ready");
    expect(calls).toEqual(["retrieve:titles", "update:releaseDate,releaseOrdinal"]);
    expect(imported).toEqual([]);
  });

  it("propagates schema upgrade failures", async () => {
    const { client, calls } = fakeClient({ documents: 12, fields: [], updateStatus: 422 });
    await expect(ensureTitlesIndexed(client as never)).rejects.toThrow("upgrade failed");
    expect(calls).not.toContain("import:titles");
  });

  it("repairs legacy sort fields, preserves their settings, and is safe to rerun", async () => {
    const fields = [
      { name: "slug", type: "string", sort: false, optional: false },
      { name: "name", type: "string", sort: false, facet: true, locale: "en" },
      { name: "comingSoon" },
      { name: "releaseDate" },
      { name: "releaseOrdinal" },
    ];
    const original = fields.map((field) => ({ ...field }));
    const { client, calls, imported, updates } = fakeClient({ documents: 6, fields });

    expect(await ensureTitlesIndexed(client as never)).toBe("ready");
    expect(updates).toEqual([
      { fields: [{ name: "slug", drop: true }, { ...original[0], sort: true }] },
      { fields: [{ name: "name", drop: true }, { ...original[1], sort: true }] },
    ]);
    expect(imported).toEqual([]);
    expect(calls).not.toContain("create:titles");

    expect(await ensureTitlesIndexed(client as never)).toBe("ready");
    expect(updates).toHaveLength(2);
    expect(imported).toEqual([]);
  });

  it.each([404, 422])("propagates sort upgrade failure %i without creating or importing", async (status) => {
    const { client, calls, imported } = fakeClient({
      documents: 6,
      fields: [
        { name: "slug", type: "string", sort: false },
        { name: "comingSoon" },
        { name: "releaseDate" },
        { name: "releaseOrdinal" },
      ],
      updateStatus: status,
    });
    await expect(ensureTitlesIndexed(client as never)).rejects.toThrow("upgrade failed");
    expect(calls).toEqual(["retrieve:titles", "update:slug,slug"]);
    expect(imported).toEqual([]);
  });

  it("reports unsuccessful document imports", async () => {
    const { client } = fakeClient({ documents: 0, importFailure: true });
    await expect(ensureTitlesIndexed(client as never)).rejects.toThrow(/Failed to index/);
  });

  it("creates and loads the sample catalog when the collection is missing", async () => {
    const { client, calls, imported } = fakeClient({ missing: true });
    const result = await ensureTitlesIndexed(client as never);
    expect(result).toBe("indexed");
    expect(calls).toEqual([`retrieve:${titlesCollection.name}`, `create:${titlesCollection.name}`, `import:${titlesCollection.name}`]);
    expect(imported).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ slug: "made", name: "Made", comingSoon: false }),
        expect.objectContaining({ slug: "funny-farm-spies-like-us", comingSoon: true, releaseDate: "2010-07-06" }),
        expect.objectContaining({ slug: "mutiny", comingSoon: true }),
      ]),
    );
    expect(imported.find((doc) => (doc as { slug?: string }).slug === "mutiny")).not.toHaveProperty("releaseDate");
  });

  it("loads the sample catalog into an empty collection", async () => {
    const { client, calls } = fakeClient({ documents: 0, createStatus: 409 });
    const result = await ensureTitlesIndexed(client as never);
    expect(result).toBe("indexed");
    expect(calls).toEqual([`retrieve:${titlesCollection.name}`, `import:${titlesCollection.name}`]);
  });
});

describe("findTitles", () => {
  it("searches the sample catalog when Typesense is not configured", async () => {
    const absent = await findTitles("not-in-this-sample");
    expect(absent.items).toEqual([]);
    const bridge = await findTitles("bridge");
    expect(bridge.items.map((item) => item.name)).toEqual(["A Bridge Too Far"]);
    const made = await findTitles("made");
    expect(made.items.map((item) => item.name)).toEqual(["Made"]);
    expect(made.total).toBe(1);
  });

  it("queries Typesense and keeps the sample poster for a known slug", async () => {
    process.env.TYPESENSE_API_KEY = "test-key";
    const { client, calls, searches } = fakeClient({
      documents: 3,
      found: 2,
      hits: [{ document: { slug: "made", name: "Made", kind: "movie", year: 2026 } }],
    });
    const result = await findTitles("ma", undefined, 5, client as never);
    expect(calls).toContain(`search:${titlesCollection.name}`);
    expect(searches[0]).toMatchObject({ q: "ma", query_by: "name", prefix: true, per_page: 5 });
    expect(result.total).toBe(2);
    expect(result.items[0]).toMatchObject({ slug: "made", name: "Made", poster: ["#6b3fa0", "#1b0f3a"] });
  });

  it("asks Typesense for shows by kind, TV rating, and page", async () => {
    process.env.TYPESENSE_API_KEY = "test-key";
    const { client, searches } = fakeClient({
      documents: 40,
      found: 10,
      fields: [
        { name: "slug", sort: true },
        { name: "name", sort: true },
        { name: "kind" },
        { name: "year" },
        { name: "formats" },
        { name: "rating" },
        { name: "comingSoon" },
      ],
      hits: [
        {
          document: {
            slug: "glass-orchard-s1-d2-bonus",
            name: "Glass Orchard - Season 1 - Disc 2 (Bonus Features)",
            kind: "show",
            year: 2023,
            formats: ["SD on Blu-Ray"],
          },
        },
      ],
    });
    const result = await findTitles("", "SD on Blu-Ray", 8, client as never, "shows", {
      ratings: ["TV-MA"],
      orderby: "newest",
      page: 2,
      pageSize: 8,
    });
    expect(searches[0]).toMatchObject({
      q: "*",
      per_page: 8,
      page: 2,
      sort_by: "year:desc,slug:asc",
      filter_by: "formats:=[`SD on Blu-Ray`] && rating:=[`TV-MA`] && kind:=show && comingSoon:!=true",
    });
    expect(result.total).toBe(10);
    expect(result.items[0]).toMatchObject({ slug: "glass-orchard-s1-d2-bonus", kind: "show", catalogFormats: ["SD on Blu-Ray"], runtime: "" });
  });

  it("does not search shows when the collection has no kind field", async () => {
    process.env.TYPESENSE_API_KEY = "test-key";
    const { client } = fakeClient({
      documents: 6,
      fields: [{ name: "slug" }, { name: "name" }, { name: "year" }],
    });
    await expect(findTitles("", undefined, 8, client as never, "shows", { pageSize: 8 })).rejects.toMatchObject({
      code: "incompatible",
    });
  });

  it("searches movies and shows together without the movies kind filter", async () => {
    process.env.TYPESENSE_API_KEY = "test-key";
    const { client, searches } = fakeClient({
      documents: 20,
      found: 1,
      fields: [
        { name: "slug", sort: true },
        { name: "name", sort: true },
        { name: "kind" },
        { name: "year" },
        { name: "comingSoon" },
      ],
      hits: [{ document: { slug: "northline-s2-d1", name: "Northline - Season 2 - Disc 1", kind: "show", year: 2025 } }],
    });
    const result = await findTitles("north", undefined, 5, client as never, "catalog");
    expect(searches[0]?.filter_by).toBe("comingSoon:!=true");
    expect(String(searches[0]?.filter_by)).not.toContain("kind:");
    expect(result.items[0]?.kind).toBe("show");
  });

  it("asks Typesense for the movies audience across the whole collection", async () => {
    process.env.TYPESENSE_API_KEY = "test-key";
    const { client, calls, searches } = fakeClient({
      documents: 400,
      found: 320,
      hits: [{ document: { slug: "made", name: "Made", kind: "movie", year: 2026, comingSoon: false } }],
    });
    const result = await findTitles("", undefined, 48, client as never, "movies");
    expect(calls).toEqual([`retrieve:${titlesCollection.name}`, `search:${titlesCollection.name}`]);
    expect(calls).not.toContain(`import:${titlesCollection.name}`);
    expect(searches[0]).toMatchObject({
      q: "*",
      per_page: 48,
      page: 1,
      sort_by: "year:desc",
      filter_by: "comingSoon:!=true",
    });
    expect(result.total).toBe(320);
    expect(result.items.map((item) => item.slug)).toEqual(["made"]);
  });

  it("sorts and pages release dates in Typesense instead of the first 250 hits", async () => {
    process.env.TYPESENSE_API_KEY = "test-key";
    const hits = [
      { document: { slug: "unknown-early", name: "Unknown Early", kind: "movie", year: 1990, comingSoon: true, releaseDate: "1999-01-02" } },
    ];
    const { client, calls, searches } = fakeClient({ documents: 400, found: 80, hits });
    const ascending = await findTitles("", undefined, 250, client as never, "coming-soon", {
      orderby: "release-date-asc",
      pageSize: 8,
    });
    expect(calls).not.toContain(`import:${titlesCollection.name}`);
    expect(searches[0]).toMatchObject({
      q: "*",
      per_page: 8,
      page: 1,
      filter_by: "comingSoon:=true",
      sort_by: "releaseOrdinal(missing_values: last):asc,slug:asc",
    });
    expect(ascending.total).toBe(80);
    expect(ascending.items.map((item) => item.slug)).toEqual(["unknown-early"]);
    expect(ascending.items[0]?.releaseDate).toBe("1999-01-02");

    const descending = await findTitles("", undefined, 250, client as never, "coming-soon", {
      orderby: "release-date-desc",
      page: 4,
      pageSize: 8,
    });
    expect(searches[1]).toMatchObject({
      per_page: 8,
      page: 4,
      sort_by: "releaseOrdinal(missing_values: last):desc,slug:asc",
    });
    expect(descending.total).toBe(80);
  });

  it("keeps a legacy collection searchable and does not invent Coming soon membership", async () => {
    process.env.TYPESENSE_API_KEY = "test-key";
    const { client, calls, searches } = fakeClient({
      documents: 12,
      found: 12,
      fields: [{ name: "slug" }, { name: "name" }, { name: "year" }, { name: "formats" }],
      hits: [{ document: { slug: "legacy-one", name: "Legacy One", kind: "movie", year: 2001 } }],
    });
    const header = await findTitles("legacy", undefined, 5, client as never);
    expect(header.total).toBe(12);
    expect(header.items[0]?.slug).toBe("legacy-one");
    expect(searches[0]).toMatchObject({ q: "legacy", per_page: 5, page: 1 });
    expect(searches[0]).not.toHaveProperty("filter_by");
    const movies = await findTitles("", undefined, 48, client as never, "movies");
    expect(movies.total).toBe(12);
    expect(searches[1]).not.toHaveProperty("filter_by");
    expect(searches[1]).toMatchObject({ sort_by: "year:desc" });
    await expect(
      findTitles("", undefined, 48, client as never, "coming-soon", { orderby: "release-date-asc", pageSize: 8 }),
    ).rejects.toThrow(/comingSoon field/);
    expect(calls).not.toContain(`import:${titlesCollection.name}`);
  });

  it("does not seed an empty or missing collection and does not fall back to samples", async () => {
    process.env.TYPESENSE_API_KEY = "test-key";
    const empty = fakeClient({ documents: 0 });
    await expect(findTitles("made", undefined, 5, empty.client as never)).rejects.toMatchObject({
      name: "CatalogError",
      code: "not-ready",
    });
    expect(empty.calls).toEqual([`retrieve:${titlesCollection.name}`]);
    expect(empty.imported).toEqual([]);

    const missing = fakeClient({ missing: true });
    await expect(findTitles("made", undefined, 5, missing.client as never)).rejects.toMatchObject({ code: "not-ready" });
    expect(missing.calls).not.toContain(`create:${titlesCollection.name}`);
    expect(missing.imported).toEqual([]);

    const down = fakeClient({ documents: 4 });
    down.client.collections = () => {
      throw Object.assign(new Error("refused"), { code: "ECONNREFUSED" });
    };
    await expect(findTitles("made", undefined, 5, down.client as never)).rejects.toBeInstanceOf(CatalogError);
    await expect(findTitles("made", undefined, 5, down.client as never)).rejects.toMatchObject({ code: "unavailable" });

    const recovered = fakeClient({
      documents: 2,
      found: 1,
      hits: [{ document: { slug: "made", name: "Made", kind: "movie", year: 2026 } }],
    });
    const again = await findTitles("made", undefined, 5, recovered.client as never);
    expect(again.items.map((item) => item.slug)).toEqual(["made"]);
    expect(again.items[0]?.poster).toEqual(["#6b3fa0", "#1b0f3a"]);
  });

  it("returns no coming-soon rows when the index has titles but none are eligible", async () => {
    process.env.TYPESENSE_API_KEY = "test-key";
    const { client, searches } = fakeClient({ documents: 4, found: 0, hits: [] });
    const result = await findTitles("", undefined, 48, client as never, "coming-soon", { pageSize: 8 });
    expect(result).toEqual({ items: [], total: 0 });
    expect(searches[0]).toMatchObject({ filter_by: "comingSoon:=true" });
  });

  it("rejects an unusable year instead of ignoring it", async () => {
    process.env.TYPESENSE_API_KEY = "test-key";
    const { client, searches } = fakeClient({ documents: 4, found: 0, hits: [] });
    await findTitles("", undefined, 48, client as never, "coming-soon", { year: "nope", pageSize: 8 });
    expect(searches[0]?.filter_by).toContain("year:=-1");
    await findTitles("", undefined, 48, client as never, "coming-soon", { year: "2010-1988", pageSize: 8 });
    expect(searches[1]?.filter_by).toContain("year:=-1");
  });
});

describe("planTitleFieldUpgrade", () => {
  it("adds only missing optional fields and leaves a current schema alone", () => {
    expect(planTitleFieldUpgrade([{ name: "slug" }, { name: "name" }, { name: "year" }]).map((field) => field.name)).toEqual([
      "comingSoon",
      "releaseDate",
      "releaseOrdinal",
    ]);
    expect(
      planTitleFieldUpgrade([{ name: "comingSoon" }, { name: "releaseDate" }, { name: "releaseOrdinal" }]),
    ).toEqual([]);
    expect(planTitleFieldUpgrade([{ name: "comingSoon" }]).map((field) => field.name)).toEqual(["releaseDate", "releaseOrdinal"]);
  });
});
describe("movie filter URLs", () => {
  const query: MovieQuery = { s: "mary", format: "4K UHD", genres: ["Drama"], genreSearch: "dra", ratings: ["PG-13"], sounds: ["Dolby Atmos"], boutiques: ["Criterion"], from: "1990", to: "2026", orderby: "release-year", page: 2, view: "list" };

  it("builds and reloads combined filter, sort, and page parameters", () => {
    const href = movieHref(query, {}, false);
    expect(href).toBe("/product-type/movies?s=mary&format=4K+UHD&genre=Drama&genreSearch=dra&rating=PG-13&sound=Dolby+Atmos&boutique=Criterion&from=1990&to=2026&orderby=release-year&page=2&view=list");
    const parsed = Object.fromEntries(new URL(href, "http://localhost").searchParams);
    expect(readMovieQuery(parsed)).toEqual(query);
  });

  it("keeps filters when moving to page 2 and clamps the page", () => {
    const titles = Array.from({ length: 30 }, (_, index) => ({ slug: `movie-${index}`, name: `Movie ${index}` }) as Title);
    const page = pageMovies(titles, 2, 24);
    expect(page.page).toBe(2);
    expect(page.pages).toBe(2);
    expect(page.items).toHaveLength(6);
    expect(movieHref({ ...query, page: 1 }, { page: 2 }, false)).toContain("page=2");
    expect(pageMovies(titles, 9, 24).page).toBe(2);
  });
});

it("preserves indexed sound and boutique metadata for the existing movie filters", async () => {
  process.env.TYPESENSE_API_KEY = "test-key";
  const { client } = fakeClient({
    documents: 1,
    hits: [{ document: { slug: "external-title", name: "External Title", kind: "movie", year: 2026, formats: ["DVD"], sound: "Dolby Atmos", boutique: "Criterion" } }],
  });
  const { items } = await findTitles("", undefined, 48, client as never);
  expect(items[0]).toMatchObject({ sound: "Dolby Atmos", boutique: "Criterion" });
  expect(titlesCollection.fields).toEqual(expect.arrayContaining([
    expect.objectContaining({ name: "sound", facet: true, optional: true }),
    expect.objectContaining({ name: "boutique", facet: true, optional: true }),
  ]));
});
