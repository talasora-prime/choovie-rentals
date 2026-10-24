import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { titles } from "../lib/catalog";
import { runUpgrade, type PlannedUpdate, type SourceRecord, type UpgradeCollection, type UpgradeField } from "../lib/catalog-upgrade";
import { releaseOrdinal } from "../lib/coming-soon";
import { findTitles, search, titlesCollection } from "../lib/search";
import { suggest as headerSuggest } from "../lib/suggests";

const host = process.env.TYPESENSE_TEST_HOST ?? "127.0.0.1";
const port = Number(process.env.TYPESENSE_TEST_PORT ?? 8127);
const apiKey = process.env.TYPESENSE_TEST_KEY ?? "choovie-upgrade-proof";
const required = process.env.TYPESENSE_UPGRADE_TEST === "1";
const repoRoot = path.resolve(import.meta.dirname, "../..");
const workDir = fs.mkdtempSync(path.join(os.tmpdir(), "choovie-upgrade-live-"));

function client() {
  process.env.TYPESENSE_API_KEY = apiKey;
  process.env.TYPESENSE_HOST = host;
  process.env.TYPESENSE_PORT = String(port);
  process.env.TYPESENSE_PROTOCOL = "http";
  return search();
}

function adapt(api: ReturnType<typeof search>): UpgradeCollection {
  const collection = api.collections(titlesCollection.name);
  return {
    async retrieve() {
      const info = await collection.retrieve();
      const fields = ((info.fields ?? []) as UpgradeField[]).map((field) => ({
        name: field.name,
        type: field.type,
        facet: field.facet,
        optional: field.optional,
      }));
      return { num_documents: info.num_documents, fields };
    },
    async addFields(fields) {
      await collection.update({ fields: fields.map((field) => ({ ...field })) } as never);
    },
    exportDocuments() {
      return collection.documents().export();
    },
    async updateDocuments(documents) {
      const result = await collection.documents().import(documents, { action: "update", throwOnFail: false, return_id: true });
      return result.map((row) => ({ success: row.success === true, id: row.id, error: row.success ? undefined : row.error }));
    },
  };
}

async function reachable() {
  try {
    const response = await fetch(`http://${host}:${port}/health`, { signal: AbortSignal.timeout(1000) });
    return response.ok;
  } catch {
    return false;
  }
}

function runScript(extra: Record<string, string>) {
  const env = { ...process.env };
  delete env.DATABASE_URL;
  delete env.TYPESENSE_BACKFILL_SOURCE;
  delete env.TYPESENSE_FIELD_UPGRADE;
  delete env.TYPESENSE_KNOWN_SAMPLE_DEMO;
  delete env.TYPESENSE_UPGRADE_SNAPSHOT;
  delete env.TYPESENSE_UPGRADE_REVIEWED;
  return spawnSync(process.execPath, ["--import", "tsx", "scripts/upgrade-search-fields.ts"], {
    cwd: repoRoot,
    env: {
      ...env,
      TYPESENSE_HOST: host,
      TYPESENSE_PORT: String(port),
      TYPESENSE_PROTOCOL: "http",
      TYPESENSE_API_KEY: apiKey,
      ...extra,
    },
    encoding: "utf8",
  });
}

function expectScript(extra: Record<string, string>, status: number) {
  const result = runScript(extra);
  expect({ status: result.status, stderr: result.stderr, stdout: result.stdout }, result.stderr).toMatchObject({ status });
  return result.stdout;
}

async function exported(api: ReturnType<typeof search>) {
  const jsonl = await api.collections(titlesCollection.name).documents().export();
  const documents = jsonl.split("\n").filter(Boolean).map((line) => JSON.parse(line) as Record<string, unknown>);
  return { jsonl, documents };
}

function digest(value: string) {
  return createHash("sha256").update(value).digest("hex");
}

const legacyFields = [
  { name: "slug", type: "string" as const, sort: true },
  { name: "name", type: "string" as const, sort: true },
  { name: "kind", type: "string" as const, facet: true },
  { name: "year", type: "int32" as const, facet: true },
  { name: "formats", type: "string[]" as const, facet: true },
  { name: "genres", type: "string[]" as const, facet: true },
  { name: "rating", type: "string" as const, facet: true },
  { name: "shelfCode", type: "string" as const, optional: true },
];

describe("disposable legacy catalog upgrade", () => {
  const previousKey = process.env.TYPESENSE_API_KEY;
  let live = false;

  afterAll(async () => {
    if (live) {
      const api = client();
      await api.collections(titlesCollection.name).delete().catch(() => undefined);
    }
    fs.rmSync(workDir, { recursive: true, force: true });
    if (previousKey === undefined) delete process.env.TYPESENSE_API_KEY;
    else process.env.TYPESENSE_API_KEY = previousKey;
  });

  it("repairs a populated legacy collection without replacing it", async () => {
    if (!required) return;
    live = await reachable();
    if (!live) throw new Error(`Disposable Typesense is not reachable at ${host}:${port}.`);
    const api = client();
    await api.collections(titlesCollection.name).delete().catch(() => undefined);

    await api.collections().create({
      name: "titles",
      fields: [
        { name: "slug", type: "string" as const },
        { name: "name", type: "string" as const },
        { name: "year", type: "int32" as const },
        { name: "comingSoon", type: "string" as const, optional: true },
      ],
      default_sorting_field: "year",
    });
    await api.collections("titles").documents().create({ id: "bad-schema", slug: "bad-schema", name: "Bad Schema", year: 2001, comingSoon: "nope" });
    const refused = expectScript(
      {
        TYPESENSE_FIELD_UPGRADE: "apply",
        TYPESENSE_BACKFILL_SOURCE: "known-sample",
        TYPESENSE_KNOWN_SAMPLE_DEMO: "local",
        TYPESENSE_UPGRADE_SNAPSHOT: path.join(workDir, "refused.json"),
      },
      2,
    );
    expect(refused).toContain("outcome: incompatible-schema");
    const refusedInfo = await api.collections("titles").retrieve();
    expect(refusedInfo.fields?.find((field) => field.name === "comingSoon")?.type).toBe("string");
    expect(refusedInfo.num_documents).toBe(1);
    expect(fs.existsSync(path.join(workDir, "refused.json"))).toBe(false);
    await api.collections("titles").delete();

    const coming = titles.filter((title) => title.comingSoon === true);
    const normal = titles.filter((title) => title.comingSoon !== true).slice(0, 4);
    const fixtures = [...coming, ...normal];
    const bulkCount = 300;
    const documents = [
      ...fixtures.map((title) => ({
        id: `doc-${title.slug}`,
        slug: title.slug,
        name: title.name,
        kind: title.kind,
        year: title.year,
        formats: title.formats.length ? title.formats : ["DVD"],
        genres: title.genres.length ? title.genres : ["Drama"],
        rating: title.rating || "PG",
        shelfCode: `fixture-${title.slug}`,
      })),
      {
        id: "doc-mutiny-copy",
        slug: "mutiny",
        name: "Mutiny copy",
        kind: "movie",
        year: 2026,
        formats: ["DVD"],
        genres: ["Drama"],
        rating: "PG",
        shelfCode: "copy",
      },
      {
        id: "doc-noslug",
        slug: "",
        name: "No Slug",
        kind: "movie",
        year: 1991,
        formats: ["DVD"],
        genres: ["Drama"],
        rating: "PG",
        shelfCode: "noslug",
      },
      ...Array.from({ length: bulkCount }, (_, index) => ({
        id: `doc-bulk-${String(index).padStart(4, "0")}`,
        slug: `bulk-${String(index).padStart(4, "0")}`,
        name: index === 5 ? "Later Page Western" : `Bulk ${index}`,
        kind: "movie" as const,
        year: 1980 + (index % 40),
        formats: index === 5 ? ["Blu-Ray"] : index % 2 === 0 ? ["Blu-Ray"] : ["DVD"],
        genres: index === 5 ? ["Western"] : ["Drama"],
        rating: index === 5 ? "PG" : "R",
        shelfCode: `bulk-${index}`,
      })),
    ];
    expect(documents.length).toBeGreaterThan(250);
    await api.collections().create({ name: "titles", fields: legacyFields, default_sorting_field: "year" });
    const imported = await api.collections("titles").documents().import(documents, { action: "create", throwOnFail: false });
    expect(imported.filter((row) => row.success === false)).toEqual([]);
    const before = await exported(api);
    const beforeIds = before.documents.map((document) => document.id).sort();
    expect(before.documents).toHaveLength(documents.length);

    const dry = expectScript({ TYPESENSE_BACKFILL_SOURCE: "known-sample" }, 0);
    expect(dry).toContain("outcome: dry-run");
    expect(dry).toContain("backfill: planned");
    expect(digest((await exported(api)).jsonl)).toBe(digest(before.jsonl));
    expect((await api.collections("titles").retrieve()).fields?.some((field) => field.name === "comingSoon")).toBe(false);

    const schemaSnapshot = path.join(workDir, "schema-only.json");
    const schemaOnly = expectScript(
      { TYPESENSE_FIELD_UPGRADE: "apply", TYPESENSE_UPGRADE_SNAPSHOT: schemaSnapshot },
      0,
    );
    expect(schemaOnly).toContain("outcome: schema-only");
    expect(schemaOnly).toContain("values-populated: no");
    expect(schemaOnly).toContain("backfill: not-requested");
    const schemaFields = await api.collections("titles").retrieve();
    expect(schemaFields.num_documents).toBe(documents.length);
    expect(schemaFields.fields?.map((field) => field.name)).toEqual(expect.arrayContaining(["comingSoon", "releaseDate", "releaseOrdinal", "shelfCode"]));
    const afterSchema = await exported(api);
    expect(afterSchema.documents.every((document) => document.comingSoon === undefined && document.releaseDate === undefined && document.releaseOrdinal === undefined)).toBe(true);
    expect(afterSchema.documents.map((document) => document.id).sort()).toEqual(beforeIds);

    const emptyComingSoon = await findTitles("", undefined, 250, api, "coming-soon", { pageSize: 8 });
    expect(emptyComingSoon).toEqual({ items: [], total: 0 });
    const moviesBeforeBackfill = await findTitles("", undefined, 48, api, "movies");
    expect(moviesBeforeBackfill.total).toBe(documents.length);
    expect(moviesBeforeBackfill.items.length).toBeGreaterThan(0);

    await api.collections("titles").documents("doc-funny-farm-spies-like-us").update({ releaseDate: "1999-01-01" });
    let failLittleNicky = true;
    const partial = await runUpgrade({
      mode: "apply",
      source: "known-sample",
      knownSampleDemo: true,
      knownSampleTitles: titles,
      snapshotPath: path.join(workDir, "partial.json"),
      repoRoot,
      loopback: true,
      collection: adapt(api),
      writeUpdates: async (updates: PlannedUpdate[]) => {
        const allowed = updates.filter((update) => update.id !== "doc-little-nicky" || !failLittleNicky);
        const written = await adapt(api).updateDocuments(allowed.map((update) => ({ id: update.id, ...update.set })));
        return updates.map((update) => {
          const receipt = written.find((item) => item.id === update.id);
          return receipt?.success ? { id: update.id, success: true as const } : { id: update.id, success: false as const, error: "injected failure" };
        });
      },
    });
    expect(partial.exitCode).toBe(1);
    expect(partial.lines).toContain("outcome: partial-failure");
    const midway = new Map((await exported(api)).documents.map((document) => [document.id, document]));
    expect(midway.get("doc-little-nicky")?.comingSoon).toBeUndefined();
    expect(midway.get("doc-ice-cream-man")).toMatchObject({ comingSoon: true, shelfCode: "fixture-ice-cream-man" });
    expect(midway.get("doc-ice-cream-man")?.releaseOrdinal).toBeUndefined();
    expect(midway.get("doc-funny-farm-spies-like-us")).toMatchObject({ comingSoon: true, releaseDate: "1999-01-01", shelfCode: "fixture-funny-farm-spies-like-us" });
    expect(midway.get("doc-funny-farm-spies-like-us")?.releaseOrdinal).toBeUndefined();
    expect(midway.get("doc-mutiny")?.comingSoon).toBeUndefined();
    expect(midway.get("doc-mutiny-copy")?.comingSoon).toBeUndefined();
    expect(midway.get("doc-made")?.comingSoon).toBeUndefined();
    expect(midway.get("doc-bulk-0005")?.comingSoon).toBeUndefined();
    expect(midway.get("doc-bulk-0005")?.shelfCode).toBe("bulk-5");

    failLittleNicky = false;
    const finished = expectScript(
      {
        TYPESENSE_FIELD_UPGRADE: "apply",
        TYPESENSE_BACKFILL_SOURCE: "known-sample",
        TYPESENSE_KNOWN_SAMPLE_DEMO: "local",
        TYPESENSE_UPGRADE_SNAPSHOT: path.join(workDir, "finish.json"),
      },
      0,
    );
    expect(finished).toContain("outcome: applied");
    expect(finished).toContain("planned-updates: 1");
    const repeated = expectScript(
      {
        TYPESENSE_FIELD_UPGRADE: "apply",
        TYPESENSE_BACKFILL_SOURCE: "known-sample",
        TYPESENSE_KNOWN_SAMPLE_DEMO: "local",
        TYPESENSE_UPGRADE_SNAPSHOT: path.join(workDir, "repeat.json"),
      },
      0,
    );
    expect(repeated).toContain("planned-updates: 0");
    const repaired = new Map((await exported(api)).documents.map((document) => [document.id, document]));
    expect(repaired.size).toBe(documents.length);
    expect([...repaired.keys()].sort()).toEqual(beforeIds);
    expect(repaired.get("doc-little-nicky")).toMatchObject({
      comingSoon: true,
      releaseDate: "2000-11-10",
      releaseOrdinal: releaseOrdinal("2000-11-10"),
      shelfCode: "fixture-little-nicky",
    });
    expect(repaired.get("doc-last-man-standing-the-last-boyscout")).toMatchObject({
      comingSoon: true,
      releaseDate: "2010-07-06",
      releaseOrdinal: 20100706,
    });
    expect(repaired.get("doc-funny-farm-spies-like-us")?.releaseDate).toBe("1999-01-01");
    expect(repaired.get("doc-ice-cream-man")?.releaseDate).toBeUndefined();
    expect(repaired.get("doc-bulk-0001")?.shelfCode).toBe("bulk-1");
    expect((await api.collections("titles").retrieve()).num_documents).toBe(documents.length);

    const sampleComingSoon = await findTitles("", undefined, 250, api, "coming-soon", { orderby: "release-date-asc", pageSize: 8 });
    expect(sampleComingSoon.total).toBe(coming.length - 1);
    expect(sampleComingSoon.items.some((item) => item.slug === "mutiny")).toBe(false);
    expect(sampleComingSoon.items.every((item) => item.comingSoon === true)).toBe(true);
    const movies = await findTitles("", undefined, 48, api, "movies");
    expect(movies.total).toBe(documents.length - sampleComingSoon.total);
    const madeInMovies = await findTitles("Made", undefined, 5, api, "movies");
    expect(madeInMovies.items.some((item) => item.slug === "made")).toBe(true);
    const excluded = await findTitles("Ice Cream Man", undefined, 5, api, "movies");
    expect(excluded.items.some((item) => item.slug === "ice-cream-man")).toBe(false);
    const suggested = await headerSuggest("Little Nicky", 5);
    expect(suggested.items[0]).toMatchObject({ slug: "little-nicky", url: "/product/little-nicky" });

    await api.collections("titles").documents("doc-made").update({ shelfCode: "changed-during-upgrade" });
    await api.collections("titles").documents().create({
      id: "doc-concurrent",
      slug: "concurrent-title",
      name: "Concurrent Title",
      kind: "movie",
      year: 2004,
      formats: ["DVD"],
      genres: ["Drama"],
      rating: "PG",
      shelfCode: "new",
    });
    await api.collections("titles").documents("doc-bulk-0299").delete();
    const restored = expectScript({ TYPESENSE_FIELD_UPGRADE: "restore", TYPESENSE_UPGRADE_SNAPSHOT: schemaSnapshot }, 0);
    expect(restored).toContain("outcome: restored");
    expect(restored).toContain("doc-bulk-0299");
    expect(restored).toContain("doc-concurrent");
    const recovered = new Map((await exported(api)).documents.map((document) => [document.id, document]));
    expect(recovered.has("doc-bulk-0299")).toBe(false);
    expect(recovered.get("doc-concurrent")?.shelfCode).toBe("new");
    expect(recovered.get("doc-made")).toMatchObject({ name: "Made", shelfCode: "changed-during-upgrade" });
    expect(recovered.get("doc-made")?.comingSoon).toBeUndefined();
    expect(recovered.get("doc-little-nicky")?.comingSoon).toBeUndefined();
    expect(recovered.get("doc-little-nicky")?.releaseDate).toBeUndefined();
    expect(recovered.get("doc-funny-farm-spies-like-us")?.releaseDate).toBeUndefined();
    expect(recovered.get("doc-ice-cream-man")?.shelfCode).toBe("fixture-ice-cream-man");

    const datedCount = 20;
    const undatedCount = 12;
    const records: SourceRecord[] = [
      ...Array.from({ length: datedCount }, (_, index) => {
        const day = String((index % 27) + 1).padStart(2, "0");
        const month = String((index % 12) + 1).padStart(2, "0");
        const iso = `2012-${month}-${day}`;
        return {
          identity: `bulk-${String(index).padStart(4, "0")}`,
          comingSoon: { status: "established" as const, value: true as const },
          releaseDate: { status: "established" as const, value: iso },
        };
      }),
      ...Array.from({ length: undatedCount }, (_, index) => ({
        identity: `bulk-${String(index + datedCount).padStart(4, "0")}`,
        comingSoon: { status: "established" as const, value: true as const },
        releaseDate: { status: "established" as const, value: null },
      })),
    ];
    const large = await runUpgrade({
      mode: "apply",
      source: "records",
      records,
      snapshotPath: path.join(workDir, "large.json"),
      repoRoot,
      loopback: true,
      collection: adapt(api),
    });
    expect(large.exitCode).toBe(0);
    const pageSize = 8;
    const eligible = records.map((record) => ({
      slug: record.identity,
      ordinal: record.releaseDate.status === "established" && record.releaseDate.value ? releaseOrdinal(record.releaseDate.value) : null,
    }));
    const dated = eligible.filter((item) => item.ordinal !== null).sort((a, b) => a.ordinal! - b.ordinal! || a.slug.localeCompare(b.slug));
    const undated = eligible.filter((item) => item.ordinal === null).sort((a, b) => a.slug.localeCompare(b.slug));
    const ascending = [...dated, ...undated];
    expect(ascending.length).toBe(datedCount + undatedCount);
    const firstPage = await findTitles("", undefined, 250, api, "coming-soon", { orderby: "release-date-asc", page: 1, pageSize });
    expect(firstPage.total).toBe(ascending.length);
    expect(firstPage.total).toBeGreaterThan(pageSize);
    expect(firstPage.items.map((item) => item.slug)).toEqual(ascending.slice(0, pageSize).map((item) => item.slug));
    const lastPageNumber = Math.ceil(ascending.length / pageSize);
    const lastPage = await findTitles("", undefined, 250, api, "coming-soon", { orderby: "release-date-asc", page: lastPageNumber, pageSize });
    expect(lastPage.items.map((item) => item.slug)).toEqual(ascending.slice((lastPageNumber - 1) * pageSize).map((item) => item.slug));
    expect(lastPage.items.every((item) => item.releaseDate == null)).toBe(true);
    const descending = await findTitles("", undefined, 250, api, "coming-soon", { orderby: "release-date-desc", page: 1, pageSize });
    const descSlugs = [...dated].reverse().concat(undated).slice(0, pageSize).map((item) => item.slug);
    expect(descending.items.map((item) => item.slug)).toEqual(descSlugs);
    const western = await findTitles("", undefined, 250, api, "coming-soon", { genres: ["Western"], orderby: "name", pageSize: 8 });
    expect(western.items.map((item) => item.slug)).toEqual(["bulk-0005"]);
    const moviePage = await findTitles("", undefined, 48, api, "movies");
    const documentCount = (await api.collections("titles").retrieve()).num_documents ?? 0;
    expect(documentCount).toBeGreaterThan(250);
    expect(moviePage.total).toBe(documentCount - firstPage.total);
    const madeAfter = await findTitles("Made", undefined, 5, api, "movies");
    expect(madeAfter.items.some((item) => item.slug === "made")).toBe(true);
    const excludedBulk = await findTitles("Later Page Western", undefined, 5, api, "movies");
    expect(excludedBulk.total).toBe(0);
    const header = await headerSuggest("Later Page Western", 5);
    expect(header.items[0]?.url).toBe("/product/bulk-0005");
    const raw = new Map((await exported(api)).documents.map((document) => [document.id, document]));
    expect(raw.get("doc-bulk-0000")).toMatchObject({ comingSoon: true, releaseDate: "2012-01-01", releaseOrdinal: 20120101, shelfCode: "bulk-0" });
    expect(raw.get("doc-bulk-0020")).toMatchObject({ comingSoon: true, shelfCode: "bulk-20" });
    expect(raw.get("doc-bulk-0020")?.releaseOrdinal).toBeUndefined();
    expect(raw.get("doc-made")?.comingSoon).toBeUndefined();
  }, 120_000);
});
