import { beforeEach, describe, expect, it } from "vitest";
import { ensureTitlesIndexed, findTitles, titlesCollection } from "../lib/search";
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
  };
};

function fakeClient(options: {
  documents?: number;
  missing?: boolean;
  createStatus?: number;
  hits?: Hit[];
  found?: number;
  fields?: Array<{ name: string }>;
}) {
  const calls: string[] = [];
  const imported: unknown[] = [];
  const searches: Record<string, unknown>[] = [];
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
              { name: "slug" },
              { name: "name" },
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
        documents() {
          return {
            async import(docs: unknown[]) {
              calls.push(`import:${name}`);
              imported.push(...docs);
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
  return { client, calls, imported, searches };
}

beforeEach(() => {
  delete process.env.TYPESENSE_API_KEY;
});

describe("ensureTitlesIndexed", () => {
  it("leaves a collection that already has documents", async () => {
    const { client, calls } = fakeClient({ documents: 12 });
    const result = await ensureTitlesIndexed(client as never);
    expect(result).toBe("ready");
    expect(calls).toEqual([`retrieve:${titlesCollection.name}`]);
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

  it("asks Typesense for the movies audience across the whole collection", async () => {
    process.env.TYPESENSE_API_KEY = "test-key";
    const { client, calls, searches } = fakeClient({
      documents: 400,
      found: 320,
      hits: [{ document: { slug: "made", name: "Made", kind: "movie", year: 2026, comingSoon: false } }],
    });
    const result = await findTitles("", undefined, 48, client as never, "movies");
    expect(calls).toEqual([
      `retrieve:${titlesCollection.name}`,
      `retrieve:${titlesCollection.name}`,
      `search:${titlesCollection.name}`,
    ]);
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
