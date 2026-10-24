import { beforeEach, describe, expect, it } from "vitest";
import { ensureTitlesIndexed, findTitles, titlesCollection } from "../lib/search";

type Hit = { document: { slug: string; name: string; kind: string; year: number } };

function fakeClient(options: {
  documents?: number;
  missing?: boolean;
  createStatus?: number;
  hits?: Hit[];
  found?: number;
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
          return { num_documents: options.documents ?? 0 };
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
      expect.arrayContaining([expect.objectContaining({ slug: "made", name: "Made" })]),
    );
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
});
