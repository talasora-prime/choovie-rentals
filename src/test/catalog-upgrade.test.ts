import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  assessTitleFields,
  auditPostgresRows,
  knownSampleRecord,
  parseIndexedDocument,
  planBackfill,
  planMissingTitleDocuments,
  planRestore,
  runUpgrade,
  TITLE_UPGRADE_FIELDS,
  type IndexedTitle,
  type PlannedUpdate,
  type PostgresTitleRow,
  type SourceRecord,
  type UpgradeCollection,
} from "@/lib/catalog-upgrade";

const repoRoot = path.resolve(import.meta.dirname, "../..");
const tempDirs: string[] = [];

afterEach(() => {
  for (const dir of tempDirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

function tempDir() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "choovie-upgrade-"));
  tempDirs.push(dir);
  return dir;
}

function indexed(partial: Partial<IndexedTitle> & Pick<IndexedTitle, "id">): IndexedTitle {
  return {
    slug: partial.slug ?? null,
    comingSoon: partial.comingSoon ?? null,
    comingSoonInvalid: partial.comingSoonInvalid ?? false,
    releaseDate: partial.releaseDate ?? null,
    releaseDateInvalid: partial.releaseDateInvalid ?? false,
    releaseOrdinal: partial.releaseOrdinal ?? null,
    releaseOrdinalInvalid: partial.releaseOrdinalInvalid ?? false,
    ...partial,
  };
}

function source(identity: string, comingSoon: SourceRecord["comingSoon"], releaseDate: SourceRecord["releaseDate"]): SourceRecord {
  return { identity, comingSoon, releaseDate };
}

function establishedTrue(identity: string, date: string | null = null): SourceRecord {
  return source(
    identity,
    { status: "established", value: true },
    date === null ? { status: "established", value: null } : { status: "established", value: date },
  );
}

describe("assessTitleFields", () => {
  it("adds missing optional fields and reports an incompatible type without replacing it", () => {
    expect(assessTitleFields([{ name: "slug", type: "string" }]).add.map((field) => field.name)).toEqual([
      "comingSoon",
      "releaseDate",
      "releaseOrdinal",
    ]);
    expect(assessTitleFields([...TITLE_UPGRADE_FIELDS]).add).toEqual([]);
    const incompatible = assessTitleFields([{ name: "comingSoon", type: "string", optional: true }]);
    expect(incompatible.incompatible.map((field) => field.name)).toEqual(["comingSoon"]);
    expect(incompatible.add.map((field) => field.name)).toEqual(["releaseDate", "releaseOrdinal"]);
    const settings = assessTitleFields([{ name: "comingSoon", type: "bool", optional: false, facet: false }]);
    expect(settings.incompatible).toEqual([]);
    expect(settings.settingsDiffer.map((field) => field.name)).toEqual(["comingSoon"]);
  });
});

describe("postgres and sample classification", () => {
  it("does not treat default false and null as established membership or a date", () => {
    const audit = auditPostgresRows([
      { slug: "old-default", comingSoon: false, releaseDateText: null },
      { slug: "listed", comingSoon: true, releaseDateText: null },
      { slug: "dated", comingSoon: false, releaseDateText: "2010-07-06 00:00:00" },
      { slug: "shifted", comingSoon: true, releaseDateText: "2010-07-06 00:00:01" },
      { slug: "impossible", comingSoon: true, releaseDateText: "2010-02-31 00:00:00" },
    ]);
    expect(audit.defaultShaped).toBe(1);
    expect(audit.establishedComingSoon).toBe(3);
    expect(audit.establishedDates).toBe(1);
    expect(audit.invalidDates).toBe(2);
    expect(audit.records[0]).toMatchObject({
      comingSoon: { status: "unverified" },
      releaseDate: { status: "unverified" },
    });
    expect(audit.records[1]?.releaseDate.status).toBe("unverified");
    expect(audit.records[2]?.releaseDate).toEqual({ status: "established", value: "2010-07-06" });
    expect(audit.records[2]?.comingSoon.status).toBe("unverified");
    expect(auditPostgresRows([]).establishedComingSoon).toBe(0);
  });

  it("maps an explicit sample and leaves an omitted sample field unverified", () => {
    expect(knownSampleRecord({ slug: "mutiny", comingSoon: true, releaseDate: null })).toMatchObject({
      comingSoon: { status: "established", value: true },
      releaseDate: { status: "established", value: null },
    });
    expect(knownSampleRecord({ slug: "made", comingSoon: undefined, releaseDate: undefined }).comingSoon.status).toBe("unverified");
    expect(knownSampleRecord({ slug: "bad", comingSoon: true, releaseDate: "2010-02-31" }).releaseDate.status).toBe("unverified");
  });
});

describe("planBackfill", () => {
  const approved = [
    establishedTrue("dated", "2010-07-06"),
    establishedTrue("undated", null),
    establishedTrue("missing-doc", "2000-11-10"),
  ];

  it("does not update a duplicated slug, invent a missing document, or guess an unknown one", () => {
    const documents = [
      indexed({ id: "doc-dated", slug: "dated" }),
      indexed({ id: "doc-undated", slug: "undated" }),
      indexed({ id: "doc-conflict", slug: "dated", releaseDate: "1999-01-01" }),
      indexed({ id: "doc-copy", slug: "undated" }),
      indexed({ id: "doc-unknown", slug: "not-in-source" }),
      indexed({ id: "doc-noslug" }),
    ];
    const plan = planBackfill(documents, approved);
    expect(plan.updates).toEqual([]);
    expect(plan.duplicateIdentities.map((entry) => entry.identity).sort()).toEqual(["dated", "undated"]);
    expect(plan.unmatchedSource).toEqual(["missing-doc"]);
    expect(plan.unmatchedDocuments.map((entry) => entry.id).sort()).toEqual(["doc-noslug", "doc-unknown"]);
    expect(plan.conflicts).toEqual([]);
  });

  it("is idempotent, finishes a missing ordinal, and does not invent a date", () => {
    const first = planBackfill(
      [indexed({ id: "doc-dated", slug: "dated" }), indexed({ id: "doc-undated", slug: "undated" })],
      approved.filter((record) => record.identity !== "missing-doc"),
    );
    expect(first.updates).toEqual([
      { id: "doc-dated", identity: "dated", set: { comingSoon: true, releaseDate: "2010-07-06", releaseOrdinal: 20100706 } },
      { id: "doc-undated", identity: "undated", set: { comingSoon: true } },
    ]);
    const applied = [
      indexed({ id: "doc-dated", slug: "dated", comingSoon: true, releaseDate: "2010-07-06" }),
      indexed({ id: "doc-undated", slug: "undated", comingSoon: true }),
    ];
    const second = planBackfill(applied, approved.filter((record) => record.identity !== "missing-doc"));
    expect(second.updates).toEqual([{ id: "doc-dated", identity: "dated", set: { releaseOrdinal: 20100706 } }]);
    const third = planBackfill(
      [indexed({ id: "doc-dated", slug: "dated", comingSoon: true, releaseDate: "2010-07-06", releaseOrdinal: 20100706 })],
      [approved[0]],
    );
    expect(third.updates).toEqual([]);
    expect(third.unchanged).toEqual(["doc-dated"]);
    const conflict = planBackfill(
      [indexed({ id: "doc-dated", slug: "dated", comingSoon: false, releaseDate: "1999-01-01", releaseOrdinal: 19990101 })],
      [approved[0]],
    );
    expect(conflict.updates).toEqual([]);
    expect(conflict.conflicts.map((entry) => entry.field).sort()).toEqual(["comingSoon", "releaseDate"]);
  });
});

function postgresRow(slug: string, overrides: Partial<Omit<PostgresTitleRow, "slug">> = {}): PostgresTitleRow {
  return {
    slug,
    name: "Name",
    kind: "movie",
    year: 2026,
    genres: ["Drama"],
    rating: "PG",
    comingSoon: false,
    releaseDateText: null,
    ...overrides,
  };
}

describe("planMissingTitleDocuments", () => {
  it("creates a missing allowed document and skips an existing slug, an unscoped slug, an id collision, and an invalid date", () => {
    const rows = [
      postgresRow("mutiny", { name: "Mutiny", genres: ["Action"], rating: "R", comingSoon: true }),
      postgresRow("made", { name: "Made", year: 2001 }),
      postgresRow("other", { name: "Other", comingSoon: true }),
      postgresRow("little-nicky", { name: "Little Nicky", comingSoon: true, releaseDateText: "2010-02-31 00:00:00" }),
      postgresRow("signal", { name: "Signal", year: 2026 }),
      postgresRow("blank", { name: "  " }),
      postgresRow("episode", { kind: "episode" }),
      postgresRow("no-year", { year: null }),
      postgresRow("dup", { name: "Dup" }),
      postgresRow("dup", { name: "Dup 2" }),
    ];
    const plan = planMissingTitleDocuments(
      [
        indexed({ id: "doc-made", slug: "made" }),
        indexed({ id: "signal", slug: "someone-else" }),
      ],
      rows,
      ["mutiny", "made", "little-nicky", "signal", "blank", "episode", "no-year", "dup"],
    );
    expect(plan.creates).toEqual([
      {
        id: "mutiny",
        slug: "mutiny",
        name: "Mutiny",
        kind: "movie",
        year: 2026,
        formats: [],
        genres: ["Action"],
        rating: "R",
        comingSoon: true,
      },
    ]);
    expect(plan.skipped).toEqual([
      { slug: "made", reason: "existing-slug" },
      { slug: "other", reason: "unscoped" },
      { slug: "little-nicky", reason: "invalid-date" },
      { slug: "signal", reason: "id-collision" },
      { slug: "blank", reason: "empty-name" },
      { slug: "episode", reason: "bad-kind" },
      { slug: "no-year", reason: "null-year" },
      { slug: "dup", reason: "duplicate-slug" },
      { slug: "dup", reason: "duplicate-slug" },
    ]);
  });

  it("does not plan a second create after the document exists", () => {
    const rows = [postgresRow("little-nicky", { name: "Little Nicky", comingSoon: true, releaseDateText: "2000-11-10 00:00:00" })];
    const first = planMissingTitleDocuments([], rows, ["little-nicky"]);
    expect(first.creates).toEqual([
      expect.objectContaining({
        id: "little-nicky",
        formats: [],
        comingSoon: true,
        releaseDate: "2000-11-10",
        releaseOrdinal: 20001110,
      }),
    ]);
    const created = first.creates[0];
    const second = planMissingTitleDocuments(
      [indexed({ id: created.id, slug: created.slug, comingSoon: true, releaseDate: "2000-11-10", releaseOrdinal: 20001110 })],
      rows,
      ["little-nicky"],
    );
    expect(second.creates).toEqual([]);
  });
});

describe("planRestore", () => {
  it("restores only the upgraded fields and reports documents added or removed since the snapshot", () => {
    const plan = planRestore(
      [{ id: "keep", slug: "keep", name: "Keep", shelfCode: "old" }],
      [
        { id: "keep", slug: "keep", name: "Changed", shelfCode: "new", comingSoon: true, releaseDate: "2010-07-06", releaseOrdinal: 20100706 },
        { id: "added", slug: "added", name: "Added" },
      ],
    );
    expect(plan.restores).toEqual([
      { id: "keep", identity: "keep", set: { comingSoon: null, releaseDate: null, releaseOrdinal: null } },
    ]);
    expect(plan.addedSince).toEqual(["added"]);
    expect(JSON.stringify(plan.restores)).not.toContain("shelfCode");
    expect(planRestore([{ id: "gone", slug: "gone" }], []).missingNow).toEqual(["gone"]);
  });
});

describe("runUpgrade", () => {
  function fake(
    initial: Array<Record<string, unknown>>,
    fields: Array<{ name: string; type: string; optional?: boolean; facet?: boolean }>,
    withCreate = false,
  ) {
    const calls: string[] = [];
    let schema = fields.map((field) => ({ ...field }));
    let documents = initial.map((document) => ({ ...document }));
    const collection: UpgradeCollection = {
      async retrieve() {
        calls.push("retrieve");
        return { num_documents: documents.length, fields: schema };
      },
      async addFields(add) {
        calls.push(`add:${add.map((field) => field.name).join(",")}`);
        schema = [...schema, ...add.map((field) => ({ ...field }))];
      },
      async exportDocuments() {
        calls.push("export");
        return documents.map((document) => JSON.stringify(document)).join("\n");
      },
      async updateDocuments(batch) {
        calls.push(`update:${batch.map((document) => document.id).join(",")}`);
        return batch.map((patch) => {
          const document = documents.find((item) => item.id === patch.id);
          if (!document) return { success: false, id: patch.id, error: "missing" };
          for (const [key, value] of Object.entries(patch)) {
            if (key === "id") continue;
            if (value === null) delete document[key];
            else document[key] = value;
          }
          return { success: true, id: patch.id };
        });
      },
    };
    if (withCreate) {
      collection.createDocuments = async (batch) => {
        calls.push(`create:${batch.map((document) => String((document as { id?: unknown }).id)).join(",")}`);
        for (const document of batch) documents.push({ ...(document as Record<string, unknown>) });
        return batch.map((document) => ({ success: true, id: String((document as { id?: unknown }).id) }));
      };
    }
    return {
      calls,
      collection,
      read: () => documents.map((document) => ({ ...document })),
      tweak(id: string, patch: Record<string, unknown>) {
        const document = documents.find((item) => item.id === id);
        if (!document) throw new Error(`missing ${id}`);
        Object.assign(document, patch);
      },
    };
  }

  it("does not write on a dry run or when the schema type conflicts", async () => {
    const legacy = fake([{ id: "doc-1", slug: "made", name: "Made", shelfCode: "S" }], [
      { name: "slug", type: "string" },
      { name: "name", type: "string" },
    ]);
    const dry = await runUpgrade({
      mode: "dry-run",
      source: "records",
      records: [establishedTrue("made", null)],
      repoRoot,
      loopback: true,
      collection: legacy.collection,
    });
    expect(dry.exitCode).toBe(0);
    expect(dry.lines).toContain("outcome: dry-run");
    expect(legacy.calls.some((call) => call.startsWith("add") || call.startsWith("update"))).toBe(false);
    expect(legacy.read()).toEqual([{ id: "doc-1", slug: "made", name: "Made", shelfCode: "S" }]);

    const bad = fake([{ id: "doc-1", slug: "made", name: "Made" }], [{ name: "comingSoon", type: "string", optional: true }]);
    const refused = await runUpgrade({
      mode: "apply",
      source: "records",
      records: [establishedTrue("made", null)],
      snapshotPath: path.join(tempDir(), "snap.json"),
      repoRoot,
      loopback: true,
      collection: bad.collection,
    });
    expect(refused.exitCode).toBe(2);
    expect(refused.lines).toContain("outcome: incompatible-schema");
    expect(bad.calls.some((call) => call.startsWith("add") || call.startsWith("update"))).toBe(false);
  });

  it("refuses a default-shaped postgres source and a snapshot inside the repository", async () => {
    const collection = fake([], [{ name: "slug", type: "string" }]).collection;
    const blocked = await runUpgrade({
      mode: "apply",
      source: "postgres",
      postgresAudit: auditPostgresRows([{ slug: "old", comingSoon: false, releaseDateText: null }]),
      snapshotPath: path.join(tempDir(), "snap.json"),
      repoRoot,
      loopback: true,
      collection,
    });
    expect(blocked.exitCode).toBe(3);
    expect(blocked.lines).toContain("outcome: no-established-source");
    const inside = await runUpgrade({
      mode: "apply",
      source: "none",
      snapshotPath: path.join(repoRoot, "snap.json"),
      repoRoot,
      loopback: true,
      collection,
    });
    expect(inside.exitCode).toBe(2);
    expect(fs.existsSync(path.join(repoRoot, "snap.json"))).toBe(false);
  });

  it("keeps a successful document when one update fails and a second run finishes it", async () => {
    const state = fake(
      [
        { id: "doc-ok", slug: "ok", name: "Ok", shelfCode: "S" },
        { id: "doc-fail", slug: "fail", name: "Fail", shelfCode: "S" },
      ],
      [{ name: "slug", type: "string" }, { name: "name", type: "string" }],
    );
    let fail = true;
    const writeUpdates = async (updates: PlannedUpdate[]) => {
      const allowed = updates.filter((update) => update.id !== "doc-fail" || !fail);
      const applied = await state.collection.updateDocuments(allowed.map((update) => ({ id: update.id, ...update.set })));
      return updates.map((update) => {
        const receipt = applied.find((item) => item.id === update.id);
        return receipt?.success ? { id: update.id, success: true as const } : { id: update.id, success: false as const, error: "injected failure" };
      });
    };
    const records = [establishedTrue("ok", "2010-07-06"), establishedTrue("fail", null)];
    const snapshot = path.join(tempDir(), "snap.json");
    const first = await runUpgrade({
      mode: "apply",
      source: "records",
      records,
      snapshotPath: snapshot,
      repoRoot,
      loopback: true,
      collection: state.collection,
      writeUpdates,
    });
    expect(first.exitCode).toBe(1);
    expect(first.lines).toContain("outcome: partial-failure");
    expect(state.read().find((document) => document.id === "doc-ok")).toMatchObject({ comingSoon: true, releaseDate: "2010-07-06", releaseOrdinal: 20100706, shelfCode: "S" });
    expect(state.read().find((document) => document.id === "doc-fail")?.comingSoon).toBeUndefined();
    fail = false;
    const second = await runUpgrade({
      mode: "apply",
      source: "records",
      records,
      snapshotPath: path.join(tempDir(), "snap-2.json"),
      repoRoot,
      loopback: true,
      collection: state.collection,
      writeUpdates,
    });
    expect(second.exitCode).toBe(0);
    expect(second.lines).toContain("planned-updates: 1");
    expect(state.read().find((document) => document.id === "doc-fail")).toMatchObject({ comingSoon: true, shelfCode: "S" });
    expect(state.read().find((document) => document.id === "doc-ok")?.releaseDate).toBe("2010-07-06");
  });

  it("treats a schema-only apply as unpopulated and restores without reverting other fields", async () => {
    const state = fake([{ id: "doc-1", slug: "made", name: "Made", shelfCode: "before" }], [
      { name: "slug", type: "string" },
      { name: "name", type: "string" },
    ]);
    const snapshot = path.join(tempDir(), "schema.json");
    const schemaOnly = await runUpgrade({
      mode: "apply",
      source: "none",
      snapshotPath: snapshot,
      repoRoot,
      loopback: true,
      collection: state.collection,
    });
    expect(schemaOnly.exitCode).toBe(0);
    expect(schemaOnly.lines).toContain("outcome: schema-only");
    expect(schemaOnly.lines).toContain("values-populated: no");
    expect(state.read()[0]?.comingSoon).toBeUndefined();
    const filled = await runUpgrade({
      mode: "apply",
      source: "records",
      records: [establishedTrue("made", "2010-07-06")],
      snapshotPath: path.join(tempDir(), "fill.json"),
      repoRoot,
      loopback: true,
      collection: state.collection,
    });
    expect(filled.exitCode).toBe(0);
    expect(state.read()[0]).toMatchObject({ comingSoon: true, shelfCode: "before" });
    state.tweak("doc-1", { shelfCode: "after", name: "Changed" });
    const restored = await runUpgrade({
      mode: "restore",
      source: "none",
      snapshotPath: snapshot,
      repoRoot,
      loopback: true,
      collection: state.collection,
    });
    expect(restored.exitCode).toBe(0);
    expect(restored.lines).toContain("outcome: restored");
    expect(state.read()[0]).toMatchObject({ id: "doc-1", name: "Changed", shelfCode: "after" });
    expect(state.read()[0]?.comingSoon).toBeUndefined();
    expect(state.read()[0]?.releaseDate).toBeUndefined();
  });

  it("reports missing postgres documents on a dry run and does not write them", async () => {
    const state = fake([], [
      { name: "slug", type: "string" },
      { name: "comingSoon", type: "bool", optional: true, facet: true },
      { name: "releaseDate", type: "string", optional: true },
      { name: "releaseOrdinal", type: "int64", optional: true },
    ]);
    const rows = [postgresRow("mutiny", { name: "Mutiny", comingSoon: true, genres: ["Action"], rating: "R" })];
    const dry = await runUpgrade({
      mode: "dry-run",
      source: "postgres",
      postgresAudit: auditPostgresRows(rows),
      postgresRows: rows,
      allowedSlugs: ["mutiny"],
      repoRoot,
      loopback: true,
      collection: state.collection,
    });
    expect(dry.exitCode).toBe(0);
    expect(dry.lines).toContain("outcome: dry-run");
    expect(dry.lines).toContain("missing-documents: 1");
    expect(state.calls.some((call) => call.startsWith("add") || call.startsWith("update") || call.startsWith("create"))).toBe(false);
    expect(state.read()).toEqual([]);
  });

  it("refuses to create when createDocuments is missing and does not write", async () => {
    const state = fake([], [{ name: "slug", type: "string" }]);
    const rows = [postgresRow("mutiny", { name: "Mutiny", comingSoon: true })];
    const snapshot = path.join(tempDir(), "snap.json");
    const refused = await runUpgrade({
      mode: "apply",
      source: "postgres",
      postgresAudit: auditPostgresRows(rows),
      postgresRows: rows,
      allowedSlugs: ["mutiny"],
      snapshotPath: snapshot,
      repoRoot,
      loopback: true,
      collection: state.collection,
    });
    expect(refused.exitCode).toBe(2);
    expect(refused.lines).toContain("outcome: create-unsupported");
    expect(fs.existsSync(snapshot)).toBe(false);
    expect(state.calls.some((call) => call.startsWith("add") || call.startsWith("update") || call.startsWith("create"))).toBe(false);
  });

  it("creates a missing allowed document, keeps unknown fields, and does not create it again", async () => {
    const fields = [
      { name: "slug", type: "string" },
      { name: "name", type: "string" },
      { name: "kind", type: "string" },
      { name: "year", type: "int32" },
      { name: "formats", type: "string[]" },
      { name: "genres", type: "string[]" },
      { name: "rating", type: "string" },
      ...TITLE_UPGRADE_FIELDS,
    ];
    const state = fake(
      [
        { id: "doc-made", slug: "made", name: "Made", shelfCode: "S" },
        { id: "doc-custom", slug: "custom-title", name: "Custom", shelfCode: "keep" },
      ],
      fields,
      true,
    );
    const rows = [
      postgresRow("made", { name: "Made", year: 2001, genres: [], rating: "R", releaseDateText: "2010-07-06 00:00:00" }),
      postgresRow("mutiny", { name: "Mutiny", genres: ["Action", "Thriller"], rating: "R", comingSoon: true }),
      postgresRow("other", { name: "Other", comingSoon: true }),
    ];
    const first = await runUpgrade({
      mode: "apply",
      source: "postgres",
      postgresAudit: auditPostgresRows(rows),
      postgresRows: rows,
      allowedSlugs: ["made", "mutiny"],
      snapshotPath: path.join(tempDir(), "create.json"),
      repoRoot,
      loopback: true,
      collection: state.collection,
    });
    expect(first.exitCode).toBe(0);
    expect(first.lines).toContain("outcome: applied");
    expect(first.lines).toContain("missing-documents: 1");
    expect(state.read().find((document) => document.id === "mutiny")).toEqual({
      id: "mutiny",
      slug: "mutiny",
      name: "Mutiny",
      kind: "movie",
      year: 2026,
      formats: [],
      genres: ["Action", "Thriller"],
      rating: "R",
      comingSoon: true,
    });
    expect(state.read().find((document) => document.id === "doc-made")).toMatchObject({
      shelfCode: "S",
      releaseDate: "2010-07-06",
      releaseOrdinal: 20100706,
    });
    expect(state.read().find((document) => document.id === "doc-custom")).toMatchObject({ shelfCode: "keep", name: "Custom" });
    expect(state.read().some((document) => document.slug === "other")).toBe(false);
    expect(state.calls.filter((call) => call.startsWith("create:"))).toEqual(["create:mutiny"]);
    const second = await runUpgrade({
      mode: "apply",
      source: "postgres",
      postgresAudit: auditPostgresRows(rows),
      postgresRows: rows,
      allowedSlugs: ["made", "mutiny"],
      snapshotPath: path.join(tempDir(), "create-2.json"),
      repoRoot,
      loopback: true,
      collection: state.collection,
    });
    expect(second.exitCode).toBe(0);
    expect(second.lines).toContain("missing-documents: 0");
    expect(state.calls.filter((call) => call.startsWith("create:"))).toEqual(["create:mutiny"]);
  });
});

describe("indexed document identity", () => {
  it("rejects a document that has no id", () => {
    expect(parseIndexedDocument({ slug: "made" })).toBeNull();
    expect(parseIndexedDocument({ id: "doc-1", slug: "made", comingSoon: true })?.id).toBe("doc-1");
  });
});
