import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { releaseOrdinal } from "../lib/coming-soon";
import { ensureTitlesIndexed, findTitles, search, titlesCollection } from "../lib/search";

const host = process.env.TYPESENSE_TEST_HOST ?? "127.0.0.1";
const port = Number(process.env.TYPESENSE_TEST_PORT ?? 8119);
const apiKey = process.env.TYPESENSE_TEST_KEY ?? "choovie-backlog-test";
const required = process.env.TYPESENSE_TEST_REQUIRED === "1";

type Doc = {
  slug: string;
  name: string;
  kind: "movie";
  year: number;
  formats: string[];
  genres: string[];
  rating: string;
  comingSoon?: boolean;
  releaseDate?: string;
  releaseOrdinal?: number;
};

function client() {
  process.env.TYPESENSE_API_KEY = apiKey;
  process.env.TYPESENSE_HOST = host;
  process.env.TYPESENSE_PORT = String(port);
  process.env.TYPESENSE_PROTOCOL = "http";
  return search();
}

async function reachable() {
  try {
    const response = await fetch(`http://${host}:${port}/health`, { signal: AbortSignal.timeout(1000) });
    return response.ok;
  } catch {
    return false;
  }
}

const COUNT = 320;
const MOVIE_COUNT = 60;

function isoFromIndex(index: number) {
  const utc = new Date(Date.UTC(2011, 2, 1 + index));
  const month = String(utc.getUTCMonth() + 1).padStart(2, "0");
  const day = String(utc.getUTCDate()).padStart(2, "0");
  return `${utc.getUTCFullYear()}-${month}-${day}`;
}

function documents(): Doc[] {
  return Array.from({ length: COUNT }, (_, index) => {
    const comingSoon = index >= MOVIE_COUNT;
    const slug = `t-${String(index).padStart(4, "0")}`;
    const earlySlot = index - 312;
    const tied = index === 210 || index === 211;
    const invalid = index === 311;
    const undated = !invalid && !tied && earlySlot < 0 && index % 17 === 0;
    const releaseDate = invalid
      ? "2026-02-31"
      : undated
        ? undefined
        : earlySlot >= 0 && earlySlot < 8
          ? `1999-01-0${earlySlot + 1}`
          : tied
            ? "2010-07-06"
            : isoFromIndex(index);
    const ordinal = invalid || undated ? null : releaseOrdinal(releaseDate);
    return {
      slug,
      name: index === 270 ? "Later Page Western" : `Title ${slug}`,
      kind: "movie",
      year: 1980 + (index % 40),
      formats: index % 2 === 0 ? ["Blu-Ray"] : ["DVD"],
      genres: index === 270 ? ["Western"] : ["Drama"],
      rating: index % 3 === 0 ? "PG" : "R",
      ...(index === 50 ? {} : { comingSoon }),
      ...(ordinal !== null && releaseDate ? { releaseDate, releaseOrdinal: ordinal } : {}),
      ...(invalid ? { releaseDate } : {}),
    };
  });
}

function ordered(docs: Doc[], direction: "asc" | "desc") {
  const coming = docs.filter((doc) => doc.comingSoon === true);
  const dated = coming
    .filter((doc) => doc.releaseOrdinal !== undefined)
    .sort((a, b) => (direction === "asc" ? a.releaseOrdinal! - b.releaseOrdinal! : b.releaseOrdinal! - a.releaseOrdinal!) || a.slug.localeCompare(b.slug));
  const undated = coming.filter((doc) => doc.releaseOrdinal === undefined).sort((a, b) => a.slug.localeCompare(b.slug));
  return [...dated, ...undated];
}

describe("disposable Typesense collection", () => {
  const api = client();
  let live = false;
  const docs = documents();

  beforeAll(async () => {
    live = await reachable();
    if (!live && required) throw new Error(`Disposable Typesense is not reachable at ${host}:${port}.`);
  });

  afterAll(async () => {
    if (!live) return;
    await api.collections(titlesCollection.name).delete().catch(() => undefined);
    delete process.env.TYPESENSE_API_KEY;
  });

  it("filters, sorts, and totals the whole result set, including a legacy schema", async () => {
    if (!live) return;
    await api.collections(titlesCollection.name).delete().catch(() => undefined);
    await api.collections().create({
      name: "titles",
      fields: [
        { name: "slug", type: "string", sort: false },
        { name: "name", type: "string", sort: false },
        { name: "kind", type: "string", facet: true },
        { name: "year", type: "int32", facet: true },
        { name: "formats", type: "string[]", facet: true },
      ],
      default_sorting_field: "year",
    });
    await api.collections("titles").documents().import(
      [
        { slug: "legacy-one", name: "Legacy One", kind: "movie", year: 2001, formats: ["DVD"] },
        { slug: "legacy-two", name: "Legacy Two", kind: "movie", year: 1999, formats: ["Blu-Ray"] },
      ],
      { action: "create" },
    );
    const header = await findTitles("Legacy", undefined, 5, api);
    expect(header.total).toBe(2);
    expect(header.items.map((item) => item.slug).sort()).toEqual(["legacy-one", "legacy-two"]);
    const movies = await findTitles("", undefined, 48, api, "movies");
    expect(movies.total).toBe(2);
    await expect(findTitles("", undefined, 48, api, "coming-soon", { orderby: "newest", pageSize: 8 })).rejects.toThrow(/comingSoon field/);
    const before = await api.collections("titles").retrieve();
    expect(before.num_documents).toBe(2);

    const exportedBefore = await api.collections("titles").documents().export();
    await expect(api.collections("titles").documents().search({ q: "*", query_by: "name", sort_by: "name:asc,slug:asc" })).rejects.toThrow(/schema for sorting/);
    expect(await ensureTitlesIndexed(api)).toBe("ready");
    const upgraded = await api.collections("titles").retrieve();
    expect(upgraded.fields.find((field) => field.name === "slug")?.sort).toBe(true);
    expect(upgraded.fields.find((field) => field.name === "name")?.sort).toBe(true);
    expect((await api.collections("titles").documents().export()).trim().split("\n").sort()).toEqual(exportedBefore.trim().split("\n").sort());
    const sortedLegacy = await findTitles("", undefined, 48, api, "all", { orderby: "name" });
    expect(sortedLegacy.items.map((item) => item.slug)).toEqual(["legacy-one", "legacy-two"]);
    expect(await findTitles("", undefined, 48, api, "coming-soon", { orderby: "release-date-asc" })).toEqual({ items: [], total: 0 });
    expect(await ensureTitlesIndexed(api)).toBe("ready");
    expect((await api.collections("titles").retrieve()).num_documents).toBe(2);

    await api.collections("titles").delete();
    await api.collections().create(titlesCollection);
    const imported = await api.collections("titles").documents().import(docs, { action: "create" });
    const failures = imported.filter((row) => row.success === false);
    expect(failures).toEqual([]);
    expect((await api.collections("titles").retrieve()).num_documents).toBe(docs.length);

    const asc = ordered(docs, "asc");
    const pageSize = 8;
    const first = await findTitles("", undefined, 250, api, "coming-soon", { orderby: "release-date-asc", page: 1, pageSize });
    expect(first.total).toBe(asc.length);
    expect(first.total).toBeGreaterThan(250);
    expect(first.items.map((item) => item.slug)).toEqual(asc.slice(0, pageSize).map((doc) => doc.slug));
    expect(first.items.some((item) => item.releaseDate === null || item.releaseDate === "2026-02-31")).toBe(false);
    const lastPage = Math.ceil(asc.length / pageSize);
    const last = await findTitles("", undefined, 250, api, "coming-soon", {
      orderby: "release-date-asc",
      page: lastPage,
      pageSize,
    });
    expect(last.items.map((item) => item.slug)).toEqual(asc.slice((lastPage - 1) * pageSize).map((doc) => doc.slug));
    expect(last.items.every((item) => item.releaseDate == null)).toBe(true);
    expect(last.items.map((item) => item.slug)).toContain("t-0311");

    const desc = ordered(docs, "desc");
    const descending = await findTitles("", undefined, 250, api, "coming-soon", { orderby: "release-date-desc", page: 1, pageSize });
    expect(descending.items.map((item) => item.slug)).toEqual(desc.slice(0, pageSize).map((doc) => doc.slug));
    const tie = await findTitles("", undefined, 250, api, "coming-soon", {
      orderby: "release-date-asc",
      pageSize: 250,
    });
    const tieSlugs = tie.items.map((item) => item.slug);
    expect(tieSlugs.indexOf("t-0210")).toBeGreaterThanOrEqual(0);
    expect(tieSlugs.indexOf("t-0210")).toBeLessThan(tieSlugs.indexOf("t-0211"));
    expect(tieSlugs).not.toContain("t-0311");

    const western = await findTitles("", undefined, 250, api, "coming-soon", {
      genres: ["Western"],
      orderby: "name",
      pageSize: 8,
    });
    expect(western.total).toBe(1);
    expect(western.items.map((item) => item.slug)).toEqual(["t-0270"]);

    const narrowed = docs.filter(
      (doc) => doc.comingSoon === true && doc.formats.includes("Blu-Ray") && doc.rating === "PG" && doc.year >= 2000 && doc.year <= 2010,
    );
    const narrowedPage = await findTitles("", undefined, 250, api, "coming-soon", {
      formats: ["Blu-Ray"],
      ratings: ["PG"],
      year: "2000-2010",
      orderby: "name",
      pageSize: 8,
    });
    expect(narrowed.length).toBeGreaterThan(0);
    expect(narrowedPage.total).toBe(narrowed.length);

    const moviePage = await findTitles("", undefined, 48, api, "movies");
    const movieCount = docs.filter((doc) => doc.comingSoon !== true).length;
    expect(moviePage.total).toBe(movieCount);
    expect(moviePage.items).toHaveLength(48);
    expect(moviePage.items.some((item) => item.comingSoon === true)).toBe(false);
    expect(moviePage.total).toBeGreaterThan(moviePage.items.length);

    const found = await findTitles("Later Page Western", undefined, 5, api);
    expect(found.items.map((item) => item.slug)).toEqual(["t-0270"]);
    expect(found.items[0]?.comingSoon).toBe(true);

    expect((await api.collections("titles").retrieve()).num_documents).toBe(docs.length);

    await api.collections("titles").delete();
    await api.collections().create(titlesCollection);
    await expect(findTitles("", undefined, 48, api, "coming-soon", { pageSize: 8 })).rejects.toThrow(/no documents/);
    expect((await api.collections("titles").retrieve()).num_documents).toBe(0);

    await api.collections("titles").documents().import(
      [{ slug: "only-movie", name: "Only Movie", kind: "movie", year: 2001, formats: ["DVD"], genres: ["Drama"], rating: "PG", comingSoon: false }],
      { action: "create" },
    );
    const none = await findTitles("", undefined, 48, api, "coming-soon", { pageSize: 8 });
    expect(none).toEqual({ items: [], total: 0 });
    expect((await api.collections("titles").retrieve()).num_documents).toBe(1);

    const previousPort = process.env.TYPESENSE_PORT;
    process.env.TYPESENSE_PORT = "1";
    await expect(findTitles("made")).rejects.toMatchObject({ code: "unavailable" });
    process.env.TYPESENSE_PORT = previousPort;
    const recovered = await findTitles("", undefined, 48, api, "movies");
    expect(recovered.total).toBe(1);
    expect(recovered.items.map((item) => item.slug)).toEqual(["only-movie"]);
  });
});
