// Plans and applies a non-destructive Coming Soon field upgrade.
// A postgres apply can also create missing documents for an allowed slug list.
// Request-time catalog reads do not call this module.
import fs from "node:fs";
import path from "node:path";
import type { Title } from "./catalog";
import { calendarReleaseDate, releaseOrdinal } from "./coming-soon";

export const TITLE_UPGRADE_FIELDS = [
  { name: "comingSoon", type: "bool", facet: true, optional: true },
  { name: "releaseDate", type: "string", optional: true },
  { name: "releaseOrdinal", type: "int64", optional: true },
] as const;

export type UpgradeField = { name: string; type: string; facet?: boolean; optional?: boolean };

export type Established<T> = { status: "established"; value: T } | { status: "unverified"; reason: string };

export type SourceRecord = {
  identity: string;
  comingSoon: Established<boolean>;
  releaseDate: Established<string | null>;
};

export type IndexedTitle = {
  id: string;
  slug: string | null;
  comingSoon: boolean | null;
  comingSoonInvalid: boolean;
  releaseDate: string | null;
  releaseDateInvalid: boolean;
  releaseOrdinal: number | null;
  releaseOrdinalInvalid: boolean;
};

export type TitlePatch = {
  comingSoon?: boolean | null;
  releaseDate?: string | null;
  releaseOrdinal?: number | null;
};

export type PlannedUpdate = { id: string; identity: string; set: TitlePatch };

export type BackfillConflict = {
  id: string;
  identity: string;
  field: string;
  indexValue: unknown;
  sourceValue: unknown;
};

export type BackfillPlan = {
  updates: PlannedUpdate[];
  unchanged: string[];
  conflicts: BackfillConflict[];
  duplicateIdentities: Array<{ identity: string; ids: string[] }>;
  duplicateSource: string[];
  unmatchedDocuments: Array<{ id: string; reason: string }>;
  unmatchedSource: string[];
  unverified: Array<{ id: string; identity: string; field: string; reason: string }>;
};

export type PostgresAudit = {
  records: SourceRecord[];
  rows: number;
  establishedComingSoon: number;
  establishedDates: number;
  defaultShaped: number;
  invalidDates: number;
  duplicateSource: string[];
};

export type PostgresTitleRow = {
  slug: string;
  name: string;
  kind: string;
  year: number | null;
  genres: readonly string[];
  rating: string | null;
  comingSoon: boolean;
  releaseDateText: string | null;
};

export const MISSING_DOCUMENT_SKIP_REASONS = [
  "duplicate-slug",
  "unscoped",
  "empty-name",
  "bad-kind",
  "null-year",
  "invalid-date",
  "existing-slug",
  "id-collision",
] as const;

export type MissingDocumentSkipReason = (typeof MISSING_DOCUMENT_SKIP_REASONS)[number];

export type MissingTitleDocument = {
  id: string;
  slug: string;
  name: string;
  kind: "movie" | "show";
  year: number;
  formats: [];
  genres: string[];
  rating: string;
  comingSoon: boolean;
  releaseDate?: string;
  releaseOrdinal?: number;
};

export type MissingDocumentPlan = {
  creates: MissingTitleDocument[];
  skipped: Array<{ slug: string; reason: MissingDocumentSkipReason }>;
};

export type UpdateReceipt = { id: string; success: true } | { id: string; success: false; error: string };

export type UpgradeCollection = {
  retrieve(): Promise<{ num_documents?: number; fields?: UpgradeField[] }>;
  addFields(fields: readonly UpgradeField[]): Promise<void>;
  exportDocuments(): Promise<string>;
  updateDocuments(documents: Array<{ id: string } & TitlePatch>): Promise<Array<{ success: boolean; id?: string; error?: string }>>;
  /** Create semantics only. Callers must not upsert or replace the collection. */
  createDocuments?(documents: readonly object[]): Promise<Array<{ success: boolean; id?: string; error?: string }>>;
};

export type UpgradeSnapshot = {
  version: 1;
  collection: "titles";
  documentCount: number;
  fields: UpgradeField[];
  documents: Array<Record<string, unknown>>;
};

type UpgradeMode = "dry-run" | "apply" | "restore";

export type UpgradeRequest = {
  mode: UpgradeMode;
  source: "none" | "known-sample" | "postgres" | "records";
  records?: SourceRecord[];
  postgresAudit?: PostgresAudit;
  postgresRows?: readonly PostgresTitleRow[];
  allowedSlugs?: readonly string[];
  knownSampleDemo?: boolean;
  knownSampleTitles?: readonly Title[];
  snapshotPath?: string;
  repoRoot: string;
  loopback: boolean;
  reviewed?: boolean;
  collection: UpgradeCollection;
  writeUpdates?: (updates: PlannedUpdate[]) => Promise<UpdateReceipt[]>;
};

export type UpgradeReport = {
  exitCode: number;
  lines: string[];
  snapshotWritten: string | null;
};

type FieldAssessment = {
  add: Array<(typeof TITLE_UPGRADE_FIELDS)[number]>;
  compatible: string[];
  settingsDiffer: Array<{ name: string; reason: string }>;
  incompatible: Array<{ name: string; reason: string }>;
};

export function assessTitleFields(fields: UpgradeField[]): FieldAssessment {
  const byName = new Map(fields.flatMap((field) => (field.name ? [[field.name, field] as const] : [])));
  const assessment: FieldAssessment = { add: [], compatible: [], settingsDiffer: [], incompatible: [] };
  for (const expected of TITLE_UPGRADE_FIELDS) {
    const actual = byName.get(expected.name);
    if (!actual) {
      assessment.add.push(expected);
      continue;
    }
    if (actual.type !== expected.type) {
      assessment.incompatible.push({
        name: expected.name,
        reason: `type is ${actual.type || "missing"}, expected ${expected.type}. The existing definition was not replaced.`,
      });
      continue;
    }
    const problems: string[] = [];
    if (actual.optional !== true) problems.push("optional is not true");
    if ("facet" in expected && expected.facet === true && actual.facet !== true) problems.push("facet is not true");
    if (problems.length) {
      assessment.settingsDiffer.push({
        name: expected.name,
        reason: `${problems.join("; ")}. The existing definition was left unchanged.`,
      });
    } else {
      assessment.compatible.push(expected.name);
    }
  }
  return assessment;
}

/** A timestamp without time zone is usable only as an exact midnight calendar date. */
export function classifyTimestampText(value: string | null | undefined): { status: "absent" } | { status: "calendar"; iso: string } | { status: "invalid"; reason: string } {
  if (value == null || value.trim() === "") return { status: "absent" };
  const match = /^(\d{4}-\d{2}-\d{2})[ T]00:00:00(?:\.0+)?$/.exec(value.trim());
  if (!match) return { status: "invalid", reason: "release_date is not an exact midnight calendar timestamp." };
  const iso = calendarReleaseDate(match[1]);
  if (!iso) return { status: "invalid", reason: "release_date is not a real calendar date." };
  return { status: "calendar", iso };
}

export function classifyPostgresRow(row: { slug: string; comingSoon: boolean; releaseDateText: string | null }): {
  record: SourceRecord;
  defaultShaped: boolean;
  invalidDate: boolean;
} {
  const date = classifyTimestampText(row.releaseDateText);
  const defaultShaped = row.comingSoon === false && date.status === "absent";
  const comingSoon: Established<boolean> = row.comingSoon === true
    ? { status: "established", value: true }
    : {
        status: "unverified",
        reason: "coming_soon is false, which is also the column default. onConflictDoNothing does not prove this row was classified.",
      };
  const releaseDate: Established<string | null> = date.status === "calendar"
    ? { status: "established", value: date.iso }
    : date.status === "absent"
      ? { status: "unverified", reason: "release_date is null, which is also the column default." }
      : { status: "unverified", reason: date.reason };
  return {
    record: { identity: row.slug, comingSoon, releaseDate },
    defaultShaped,
    invalidDate: date.status === "invalid",
  };
}

export function auditPostgresRows(rows: Array<{ slug: string; comingSoon: boolean; releaseDateText: string | null }>): PostgresAudit {
  const records: SourceRecord[] = [];
  let establishedComingSoon = 0;
  let establishedDates = 0;
  let defaultShaped = 0;
  let invalidDates = 0;
  const seen = new Map<string, number>();
  for (const row of rows) {
    const classified = classifyPostgresRow(row);
    records.push(classified.record);
    if (classified.defaultShaped) defaultShaped += 1;
    if (classified.invalidDate) invalidDates += 1;
    if (classified.record.comingSoon.status === "established" && classified.record.comingSoon.value === true) establishedComingSoon += 1;
    if (classified.record.releaseDate.status === "established" && classified.record.releaseDate.value) establishedDates += 1;
    seen.set(row.slug, (seen.get(row.slug) ?? 0) + 1);
  }
  return {
    records,
    rows: rows.length,
    establishedComingSoon,
    establishedDates,
    defaultShaped,
    invalidDates,
    duplicateSource: [...seen.entries()].flatMap(([identity, count]) => (count > 1 ? [identity] : [])),
  };
}

export function knownSampleRecord(title: Pick<Title, "slug" | "comingSoon" | "releaseDate">): SourceRecord {
  const comingSoon: Established<boolean> = title.comingSoon === true
    ? { status: "established", value: true }
    : title.comingSoon === false
      ? { status: "established", value: false }
      : { status: "unverified", reason: "The sample title does not set comingSoon." };
  let releaseDate: Established<string | null>;
  if (title.releaseDate === undefined) {
    releaseDate = { status: "unverified", reason: "The sample title does not set releaseDate." };
  } else if (title.releaseDate === null) {
    releaseDate = { status: "established", value: null };
  } else {
    const iso = calendarReleaseDate(title.releaseDate);
    releaseDate = iso
      ? { status: "established", value: iso }
      : { status: "unverified", reason: "The sample releaseDate is not a real calendar date." };
  }
  return { identity: title.slug, comingSoon, releaseDate };
}

export function knownSampleRecords(titles: readonly Pick<Title, "slug" | "comingSoon" | "releaseDate">[]) {
  return titles.map((title) => knownSampleRecord(title));
}

export function assertSnapshotOutsideRepo(snapshotPath: string, repoRoot: string) {
  if (!path.isAbsolute(snapshotPath)) {
    throw new Error("Snapshot path must be absolute and outside the repository.");
  }
  const root = fs.realpathSync(repoRoot);
  const resolved = path.resolve(snapshotPath);
  const parent = path.dirname(resolved);
  const parentReal = fs.existsSync(parent) ? fs.realpathSync(parent) : parent;
  const candidate = path.join(parentReal, path.basename(resolved));
  if (candidate === root || candidate.startsWith(root + path.sep)) {
    throw new Error("Snapshot path is inside the repository. Private snapshots stay outside Git.");
  }
}

function absentOrValue(value: unknown) {
  return value === undefined || value === null ? null : value;
}

export function parseIndexedDocument(raw: Record<string, unknown>): IndexedTitle | null {
  if (typeof raw.id !== "string" || raw.id === "") return null;
  const slug = typeof raw.slug === "string" && raw.slug.trim() ? raw.slug : null;
  const comingInvalid = raw.comingSoon !== undefined && typeof raw.comingSoon !== "boolean";
  const dateInvalid = raw.releaseDate !== undefined && raw.releaseDate !== null && typeof raw.releaseDate !== "string";
  const ordinalInvalid = raw.releaseOrdinal !== undefined && raw.releaseOrdinal !== null && typeof raw.releaseOrdinal !== "number";
  return {
    id: raw.id,
    slug,
    comingSoon: typeof raw.comingSoon === "boolean" ? raw.comingSoon : null,
    comingSoonInvalid: comingInvalid,
    releaseDate: typeof raw.releaseDate === "string" ? raw.releaseDate : null,
    releaseDateInvalid: dateInvalid,
    releaseOrdinal: typeof raw.releaseOrdinal === "number" ? raw.releaseOrdinal : null,
    releaseOrdinalInvalid: ordinalInvalid,
  };
}

export function parseExport(jsonl: string) {
  const documents: Array<Record<string, unknown>> = [];
  const indexed: IndexedTitle[] = [];
  let rejected = 0;
  for (const line of jsonl.split("\n")) {
    if (!line.trim()) continue;
    let raw: unknown;
    try {
      raw = JSON.parse(line);
    } catch {
      rejected += 1;
      continue;
    }
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      rejected += 1;
      continue;
    }
    const document = parseIndexedDocument(raw as Record<string, unknown>);
    if (!document) {
      rejected += 1;
      continue;
    }
    documents.push(raw as Record<string, unknown>);
    indexed.push(document);
  }
  return { documents, indexed, rejected };
}

function pushUnverified(plan: BackfillPlan, id: string, identity: string, field: string, reason: string) {
  plan.unverified.push({ id, identity, field, reason });
}

function planMatched(document: IndexedTitle, source: SourceRecord, plan: BackfillPlan) {
  const set: TitlePatch = {};
  const conflictsBefore = plan.conflicts.length;
  if (source.comingSoon.status === "unverified") {
    pushUnverified(plan, document.id, source.identity, "comingSoon", source.comingSoon.reason);
  } else if (document.comingSoonInvalid) {
    plan.conflicts.push({
      id: document.id,
      identity: source.identity,
      field: "comingSoon",
      indexValue: "invalid",
      sourceValue: source.comingSoon.value,
    });
  } else if (document.comingSoon === null) {
    set.comingSoon = source.comingSoon.value;
  } else if (document.comingSoon !== source.comingSoon.value) {
    plan.conflicts.push({
      id: document.id,
      identity: source.identity,
      field: "comingSoon",
      indexValue: document.comingSoon,
      sourceValue: source.comingSoon.value,
    });
  }

  if (source.releaseDate.status === "unverified") {
    pushUnverified(plan, document.id, source.identity, "releaseDate", source.releaseDate.reason);
  } else if (source.releaseDate.value === null) {
    if (document.releaseDateInvalid || document.releaseOrdinalInvalid || document.releaseDate !== null || document.releaseOrdinal !== null) {
      plan.conflicts.push({
        id: document.id,
        identity: source.identity,
        field: "releaseDate",
        indexValue: document.releaseDate ?? document.releaseOrdinal,
        sourceValue: null,
      });
    }
  } else if (document.releaseDateInvalid || document.releaseOrdinalInvalid) {
    plan.conflicts.push({
      id: document.id,
      identity: source.identity,
      field: "releaseDate",
      indexValue: "invalid",
      sourceValue: source.releaseDate.value,
    });
  } else {
    const ordinal = releaseOrdinal(source.releaseDate.value);
    if (ordinal === null) {
      pushUnverified(plan, document.id, source.identity, "releaseDate", "The approved date does not produce a release ordinal.");
    } else if (document.releaseDate === null) {
      if (document.releaseOrdinal !== null) {
        plan.conflicts.push({
          id: document.id,
          identity: source.identity,
          field: "releaseOrdinal",
          indexValue: document.releaseOrdinal,
          sourceValue: ordinal,
        });
      } else {
        set.releaseDate = source.releaseDate.value;
        set.releaseOrdinal = ordinal;
      }
    } else if (document.releaseDate !== source.releaseDate.value) {
      plan.conflicts.push({
        id: document.id,
        identity: source.identity,
        field: "releaseDate",
        indexValue: document.releaseDate,
        sourceValue: source.releaseDate.value,
      });
    } else if (document.releaseOrdinal === null) {
      set.releaseOrdinal = ordinal;
    } else if (document.releaseOrdinal !== ordinal) {
      plan.conflicts.push({
        id: document.id,
        identity: source.identity,
        field: "releaseOrdinal",
        indexValue: document.releaseOrdinal,
        sourceValue: ordinal,
      });
    }
  }

  if (Object.keys(set).length) plan.updates.push({ id: document.id, identity: source.identity, set });
  else if (plan.conflicts.length === conflictsBefore) plan.unchanged.push(document.id);
}

export function planBackfill(documents: readonly IndexedTitle[], source: readonly SourceRecord[]): BackfillPlan {
  const plan: BackfillPlan = {
    updates: [],
    unchanged: [],
    conflicts: [],
    duplicateIdentities: [],
    duplicateSource: [],
    unmatchedDocuments: [],
    unmatchedSource: [],
    unverified: [],
  };
  const sourceGroups = new Map<string, SourceRecord[]>();
  for (const record of source) {
    if (!record.identity) continue;
    const group = sourceGroups.get(record.identity) ?? [];
    group.push(record);
    sourceGroups.set(record.identity, group);
  }
  for (const [identity, group] of sourceGroups) {
    if (group.length > 1) plan.duplicateSource.push(identity);
  }
  const documentGroups = new Map<string, IndexedTitle[]>();
  const seenIds = new Set<string>();
  for (const document of documents) {
    if (seenIds.has(document.id)) {
      plan.duplicateIdentities.push({ identity: document.id, ids: [document.id] });
      continue;
    }
    seenIds.add(document.id);
    if (!document.slug) {
      plan.unmatchedDocuments.push({ id: document.id, reason: "Document has no slug, so its identity is not stable." });
      continue;
    }
    const group = documentGroups.get(document.slug) ?? [];
    group.push(document);
    documentGroups.set(document.slug, group);
  }
  for (const [identity, group] of documentGroups) {
    if (group.length > 1) {
      plan.duplicateIdentities.push({ identity, ids: group.map((document) => document.id) });
      continue;
    }
    const matches = sourceGroups.get(identity) ?? [];
    if (matches.length !== 1) {
      plan.unmatchedDocuments.push({
        id: group[0].id,
        reason: matches.length > 1 ? "More than one source row uses this slug." : "No source row uses this slug.",
      });
      continue;
    }
    planMatched(group[0], matches[0], plan);
  }
  for (const [identity, group] of sourceGroups) {
    if (group.length === 1 && !documentGroups.has(identity)) plan.unmatchedSource.push(identity);
  }
  return plan;
}

function missingSkipReason(
  row: PostgresTitleRow,
  allowed: ReadonlySet<string>,
  slugCounts: ReadonlyMap<string, number>,
  indexedSlugs: ReadonlySet<string>,
  indexedIds: ReadonlySet<string>,
): MissingDocumentSkipReason | null {
  if ((slugCounts.get(row.slug) ?? 0) > 1) return "duplicate-slug";
  if (!row.slug || !allowed.has(row.slug)) return "unscoped";
  if (typeof row.name !== "string" || row.name.trim() === "") return "empty-name";
  if (row.kind !== "movie" && row.kind !== "show") return "bad-kind";
  if (row.year === null || !Number.isInteger(row.year)) return "null-year";
  const date = classifyTimestampText(row.releaseDateText);
  if (date.status === "invalid" || (date.status === "calendar" && releaseOrdinal(date.iso) === null)) return "invalid-date";
  if (indexedSlugs.has(row.slug)) return "existing-slug";
  if (indexedIds.has(row.slug)) return "id-collision";
  return null;
}

/** Documents to create for allowed slugs that are absent from the index. Builds each document from the Postgres row. */
export function planMissingTitleDocuments(
  indexed: readonly IndexedTitle[],
  rows: readonly PostgresTitleRow[],
  allowedSlugs: readonly string[],
): MissingDocumentPlan {
  const allowed = new Set(allowedSlugs);
  const slugCounts = new Map<string, number>();
  for (const row of rows) slugCounts.set(row.slug, (slugCounts.get(row.slug) ?? 0) + 1);
  const indexedSlugs = new Set(indexed.flatMap((document) => (document.slug ? [document.slug] : [])));
  const indexedIds = new Set(indexed.map((document) => document.id));
  const creates: MissingTitleDocument[] = [];
  const skipped: MissingDocumentPlan["skipped"] = [];
  for (const row of rows) {
    const reason = missingSkipReason(row, allowed, slugCounts, indexedSlugs, indexedIds);
    if (reason) {
      skipped.push({ slug: row.slug, reason });
      continue;
    }
    if ((row.kind !== "movie" && row.kind !== "show") || row.year === null || !Number.isInteger(row.year)) continue;
    const date = classifyTimestampText(row.releaseDateText);
    const draft: MissingTitleDocument = {
      id: row.slug,
      slug: row.slug,
      name: row.name,
      kind: row.kind,
      year: row.year,
      formats: [],
      genres: [...(row.genres ?? [])],
      // shortcut: null rating is stored as an empty string, upgrade when the index allows an absent rating.
      rating: row.rating ?? "",
      comingSoon: row.comingSoon,
    };
    if (date.status === "calendar") {
      const ordinal = releaseOrdinal(date.iso);
      if (ordinal !== null) {
        draft.releaseDate = date.iso;
        draft.releaseOrdinal = ordinal;
      }
    }
    creates.push(draft);
  }
  return { creates, skipped };
}

export function planRestore(previous: readonly Record<string, unknown>[], current: readonly Record<string, unknown>[]) {
  const currentById = new Map<string, Record<string, unknown>>();
  const restores: PlannedUpdate[] = [];
  const missingNow: string[] = [];
  const addedSince: string[] = [];
  const alreadyMatching: string[] = [];
  const previousIds = new Set<string>();
  for (const document of current) {
    if (typeof document.id === "string") currentById.set(document.id, document);
  }
  for (const document of previous) {
    if (typeof document.id !== "string") continue;
    previousIds.add(document.id);
    const live = currentById.get(document.id);
    if (!live) {
      missingNow.push(document.id);
      continue;
    }
    const set: TitlePatch = {};
    const comingSoon = absentOrValue(document.comingSoon);
    const releaseDate = absentOrValue(document.releaseDate);
    const ordinal = absentOrValue(document.releaseOrdinal);
    if (!Object.is(comingSoon, absentOrValue(live.comingSoon))) set.comingSoon = typeof comingSoon === "boolean" ? comingSoon : null;
    if (!Object.is(releaseDate, absentOrValue(live.releaseDate))) set.releaseDate = typeof releaseDate === "string" ? releaseDate : null;
    if (!Object.is(ordinal, absentOrValue(live.releaseOrdinal))) set.releaseOrdinal = typeof ordinal === "number" ? ordinal : null;
    if (Object.keys(set).length) restores.push({ id: document.id, identity: typeof document.slug === "string" ? document.slug : document.id, set });
    else alreadyMatching.push(document.id);
  }
  for (const id of currentById.keys()) {
    if (!previousIds.has(id)) addedSince.push(id);
  }
  return { restores, missingNow, addedSince, alreadyMatching };
}

function sampleList(values: string[], limit = 20) {
  if (values.length <= limit) return values.join(", ") || "(none)";
  return `${values.slice(0, limit).join(", ")} … (+${values.length - limit})`;
}

function linesForPlan(plan: BackfillPlan, rejected: number) {
  return [
    `planned-updates: ${plan.updates.length}`,
    `unchanged: ${plan.unchanged.length}`,
    `conflicts: ${plan.conflicts.length}`,
    `duplicate-identities: ${plan.duplicateIdentities.length}`,
    `duplicate-source: ${plan.duplicateSource.length}`,
    `unmatched-documents: ${plan.unmatchedDocuments.length}`,
    `unmatched-source: ${plan.unmatchedSource.length}`,
    `unverified-fields: ${plan.unverified.length}`,
    `rejected-lines: ${rejected}`,
    `conflict-ids: ${sampleList(plan.conflicts.map((conflict) => `${conflict.id}:${conflict.field}`))}`,
    `duplicate-ids: ${sampleList(plan.duplicateIdentities.flatMap((entry) => entry.ids))}`,
    `unmatched-document-ids: ${sampleList(plan.unmatchedDocuments.map((entry) => entry.id))}`,
    `unmatched-source-ids: ${sampleList(plan.unmatchedSource)}`,
  ];
}

function sourceRecordsFor(request: UpgradeRequest) {
  if (request.source === "known-sample") return knownSampleRecords(request.knownSampleTitles ?? []);
  if (request.source === "postgres") return request.postgresAudit?.records ?? [];
  if (request.source === "records") return request.records ?? [];
  return [];
}

function postgresBlocked(request: UpgradeRequest) {
  if (request.source !== "postgres" || !request.postgresAudit) return false;
  return request.postgresAudit.establishedComingSoon === 0 && request.postgresAudit.establishedDates === 0;
}

async function readCollection(collection: UpgradeCollection) {
  const info = await collection.retrieve();
  const exported = await collection.exportDocuments();
  const parsed = parseExport(exported);
  return { info, ...parsed };
}

function snapshotOf(info: { fields?: UpgradeField[] }, documents: Array<Record<string, unknown>>): UpgradeSnapshot {
  return {
    version: 1,
    collection: "titles",
    documentCount: documents.length,
    fields: info.fields ?? [],
    documents,
  };
}

function writeSnapshot(snapshotPath: string, snapshot: UpgradeSnapshot) {
  fs.mkdirSync(path.dirname(snapshotPath), { recursive: true });
  fs.writeFileSync(snapshotPath, JSON.stringify(snapshot));
}

function readSnapshot(snapshotPath: string): UpgradeSnapshot {
  const snapshot = JSON.parse(fs.readFileSync(snapshotPath, "utf8")) as UpgradeSnapshot;
  if (snapshot.version !== 1 || snapshot.collection !== "titles" || !Array.isArray(snapshot.documents)) {
    throw new Error("Snapshot is not a titles upgrade snapshot.");
  }
  return snapshot;
}

async function defaultWrite(collection: UpgradeCollection, updates: PlannedUpdate[]): Promise<UpdateReceipt[]> {
  const receipts: UpdateReceipt[] = [];
  const size = 100;
  for (let index = 0; index < updates.length; index += size) {
    const batch = updates.slice(index, index + size);
    let response: Array<{ success: boolean; id?: string; error?: string }>;
    try {
      response = await collection.updateDocuments(batch.map((update) => ({ id: update.id, ...update.set })));
    } catch {
      receipts.push(...batch.map((update) => ({ id: update.id, success: false as const, error: "The update request failed." })));
      continue;
    }
    if (response.length !== batch.length) {
      receipts.push(...batch.map((update) => ({ id: update.id, success: false as const, error: "The update result count did not match the request." })));
      continue;
    }
    batch.forEach((update, batchIndex) => {
      const row = response[batchIndex];
      if (row?.success === true && (row.id === undefined || row.id === update.id)) receipts.push({ id: update.id, success: true });
      else receipts.push({ id: update.id, success: false, error: row?.error || "The update did not succeed." });
    });
  }
  return receipts;
}

function valueMatches(actual: unknown, expected: unknown) {
  if (expected === null || expected === undefined) return actual === undefined || actual === null;
  return Object.is(actual, expected);
}

function sameStoredValue(actual: unknown, expected: unknown) {
  if (Array.isArray(expected)) {
    return Array.isArray(actual) && actual.length === expected.length && expected.every((item, index) => Object.is(item, actual[index]));
  }
  return valueMatches(actual, expected);
}

async function defaultCreate(collection: UpgradeCollection, documents: readonly MissingTitleDocument[]): Promise<UpdateReceipt[]> {
  const createDocuments = collection.createDocuments;
  if (!createDocuments) {
    return documents.map((document) => ({ id: document.id, success: false as const, error: "createDocuments is not available." }));
  }
  const receipts: UpdateReceipt[] = [];
  const size = 100;
  for (let index = 0; index < documents.length; index += size) {
    const batch = documents.slice(index, index + size).map((document) => ({ ...document, genres: [...document.genres], formats: [] as [] }));
    let response: Array<{ success: boolean; id?: string; error?: string }>;
    try {
      response = await createDocuments(batch);
    } catch {
      receipts.push(...batch.map((document) => ({ id: document.id, success: false as const, error: "The create request failed." })));
      continue;
    }
    if (response.length !== batch.length) {
      receipts.push(...batch.map((document) => ({ id: document.id, success: false as const, error: "The create result count did not match the request." })));
      continue;
    }
    batch.forEach((document, batchIndex) => {
      const row = response[batchIndex];
      if (row?.success === true && (row.id === undefined || row.id === document.id)) receipts.push({ id: document.id, success: true });
      else receipts.push({ id: document.id, success: false, error: row?.error || "The create did not succeed." });
    });
  }
  return receipts;
}

async function confirmCreates(
  collection: UpgradeCollection,
  documents: readonly MissingTitleDocument[],
  receipts: UpdateReceipt[],
  previousCount: number,
) {
  const exported = parseExport(await collection.exportDocuments());
  const byId = new Map(exported.documents.flatMap((document) => (typeof document.id === "string" ? [[document.id, document] as const] : [])));
  const problems: string[] = [];
  let succeeded = 0;
  for (const receipt of receipts) {
    if (!receipt.success) continue;
    succeeded += 1;
    const draft = documents.find((item) => item.id === receipt.id);
    const document = byId.get(receipt.id);
    if (!draft || !document) {
      problems.push(`${receipt.id}: success result has no readable document`);
      continue;
    }
    for (const [field, expected] of Object.entries(draft)) {
      if (field === "id") continue;
      if (!sameStoredValue(document[field], expected)) problems.push(`${receipt.id}: ${field} did not match the create result`);
    }
  }
  if (exported.documents.length !== previousCount + succeeded) problems.push("document count did not match the create result");
  return { documentCount: exported.documents.length, problems };
}

async function confirmUpdates(collection: UpgradeCollection, updates: PlannedUpdate[], receipts: UpdateReceipt[]) {
  const exported = parseExport(await collection.exportDocuments());
  const byId = new Map(exported.documents.flatMap((document) => (typeof document.id === "string" ? [[document.id, document] as const] : [])));
  const problems: string[] = [];
  for (const receipt of receipts) {
    if (!receipt.success) continue;
    const update = updates.find((item) => item.id === receipt.id);
    const document = byId.get(receipt.id);
    if (!update || !document) {
      problems.push(`${receipt.id}: success result has no readable document`);
      continue;
    }
    for (const [field, expected] of Object.entries(update.set)) {
      if (!valueMatches(document[field], expected)) problems.push(`${receipt.id}: ${field} did not match the update result`);
    }
  }
  return { documentCount: exported.documents.length, problems };
}

function finish(exitCode: number, lines: string[], snapshotWritten: string | null = null): UpgradeReport {
  return { exitCode, lines, snapshotWritten };
}

export async function runUpgrade(request: UpgradeRequest): Promise<UpgradeReport> {
  const lines: string[] = [`mode: ${request.mode}`, `host: ${request.loopback ? "loopback" : "remote"}`, "collection: titles"];
  if (!request.loopback && request.reviewed !== true) {
    lines.push("outcome: refused-remote");
    lines.push("A non-loopback catalog was not read or changed. Set TYPESENSE_UPGRADE_REVIEWED=yes only for a reviewed target.");
    return finish(2, lines);
  }
  if (request.mode !== "dry-run") {
    if (!request.snapshotPath) {
      lines.push("outcome: snapshot-required");
      lines.push("Apply and restore require TYPESENSE_UPGRADE_SNAPSHOT, an absolute path outside the repository.");
      return finish(2, lines);
    }
    try {
      assertSnapshotOutsideRepo(request.snapshotPath, request.repoRoot);
    } catch (err) {
      lines.push("outcome: snapshot-refused");
      lines.push(err instanceof Error ? err.message : "Snapshot path was refused.");
      return finish(2, lines);
    }
  }
  if (request.mode === "restore") return restoreUpgrade(request, lines);

  let info: { num_documents?: number; fields?: UpgradeField[] };
  try {
    info = await request.collection.retrieve();
  } catch (err) {
    lines.push("outcome: retrieve-failed");
    lines.push(err instanceof Error && !err.message.includes("://") ? err.message : "The titles collection could not be read.");
    return finish(1, lines);
  }
  const assessment = assessTitleFields(info.fields ?? []);
  lines.push(`documents: ${info.num_documents ?? 0}`);
  lines.push(`schema-add: ${assessment.add.map((field) => field.name).join(", ") || "(none)"}`);
  lines.push(`schema-compatible: ${assessment.compatible.join(", ") || "(none)"}`);
  lines.push(`schema-settings-differ: ${assessment.settingsDiffer.map((field) => `${field.name} (${field.reason})`).join("; ") || "(none)"}`);
  lines.push(`schema-incompatible: ${assessment.incompatible.map((field) => `${field.name} (${field.reason})`).join("; ") || "(none)"}`);
  if (assessment.incompatible.length) {
    lines.push("outcome: incompatible-schema");
    lines.push("Incompatible fields were left unchanged. No schema or document write was sent.");
    return finish(2, lines);
  }
  if (request.source === "none") {
    lines.push("backfill: not-requested");
    lines.push("outcome: schema-only");
    if (request.mode === "dry-run") {
      lines.push("Dry run. The collection was not modified.");
      return finish(0, lines);
    }
    return applySchemaOnly(request, lines, assessment);
  }
  if (request.source === "known-sample") {
    lines.push("source: known-sample");
    lines.push("source-label: local demo mapping from src/lib/catalog.ts; not authority for a shared catalog");
  } else if (request.source === "postgres") {
    lines.push("source: postgres");
    lines.push("source-label: titles.coming_soon and titles.release_date; default-shaped false/null rows are not verified membership");
    lines.push("seed-note: scripts/seed.ts uses onConflictDoNothing, so running it again does not repair existing rows.");
  } else {
    lines.push("source: records");
  }
  if (postgresBlocked(request)) {
    const audit = request.postgresAudit;
    lines.push(`postgres-rows: ${audit?.rows ?? 0}`);
    lines.push(`established-coming-soon: ${audit?.establishedComingSoon ?? 0}`);
    lines.push(`established-dates: ${audit?.establishedDates ?? 0}`);
    lines.push(`default-shaped: ${audit?.defaultShaped ?? 0}`);
    lines.push(`invalid-dates: ${audit?.invalidDates ?? 0}`);
    lines.push("backfill: refused");
    lines.push("outcome: no-established-source");
    lines.push("No established Coming Soon membership or release date was found. No schema or document write was sent.");
    return finish(3, lines);
  }
  if (request.mode === "apply" && request.source === "known-sample" && request.knownSampleDemo !== true) {
    lines.push("outcome: demo-flag-required");
    lines.push("known-sample apply requires TYPESENSE_KNOWN_SAMPLE_DEMO=local. The collection was not modified.");
    return finish(2, lines);
  }

  let parsed: ReturnType<typeof parseExport>;
  try {
    const read = await readCollection(request.collection);
    info = read.info;
    parsed = read;
  } catch (err) {
    lines.push("outcome: export-failed");
    lines.push(err instanceof Error && !err.message.includes("://") ? err.message : "The titles documents could not be exported.");
    return finish(1, lines);
  }
  if (parsed.rejected) {
    lines.push(`rejected-lines: ${parsed.rejected}`);
    lines.push("outcome: unreadable-documents");
    lines.push("Some exported lines could not be read. No schema or document write was sent.");
    return finish(1, lines);
  }
  const records = sourceRecordsFor(request);
  const establishedComingSoon = records.filter((record) => record.comingSoon.status === "established" && record.comingSoon.value === true).length;
  const establishedDates = records.filter((record) => record.releaseDate.status === "established" && typeof record.releaseDate.value === "string").length;
  lines.push(`source-rows: ${records.length}`);
  lines.push(`established-coming-soon: ${establishedComingSoon}`);
  lines.push(`established-dates: ${establishedDates}`);
  if (request.postgresAudit) {
    lines.push(`default-shaped: ${request.postgresAudit.defaultShaped}`);
    lines.push(`invalid-dates: ${request.postgresAudit.invalidDates}`);
  }
  const plan = planBackfill(parsed.indexed, records);
  lines.push(...linesForPlan(plan, parsed.rejected));
  const missing = request.source === "postgres"
    ? planMissingTitleDocuments(parsed.indexed, request.postgresRows ?? [], request.allowedSlugs ?? [])
    : null;
  if (missing) {
    lines.push(`missing-documents: ${missing.creates.length}`);
    for (const reason of MISSING_DOCUMENT_SKIP_REASONS) {
      lines.push(`skipped-${reason}: ${missing.skipped.filter((item) => item.reason === reason).length}`);
    }
  }
  lines.push("backfill: planned");
  if (request.mode === "dry-run") {
    lines.push("outcome: dry-run");
    lines.push("Dry run. The collection was not modified.");
    return finish(0, lines);
  }
  if (missing && missing.creates.length > 0 && !request.collection.createDocuments) {
    lines.push("outcome: create-unsupported");
    lines.push("Missing title documents need collection.createDocuments with create semantics. No schema or document write was sent.");
    return finish(2, lines);
  }
  const snapshotPath = request.snapshotPath as string;
  writeSnapshot(snapshotPath, snapshotOf(info, parsed.documents));
  lines.push(`snapshot: ${snapshotPath}`);
  if (assessment.add.length) {
    try {
      await request.collection.addFields(assessment.add);
    } catch (err) {
      lines.push("outcome: schema-write-failed");
      lines.push(err instanceof Error && !err.message.includes("://") ? err.message : "The schema update failed. Document values were not written.");
      return finish(1, lines, snapshotPath);
    }
    const after = assessTitleFields((await request.collection.retrieve()).fields ?? []);
    if (after.incompatible.length || after.add.length) {
      lines.push("outcome: schema-confirmation-failed");
      lines.push("Schema confirmation failed after the snapshot. Document values were not written.");
      return finish(1, lines, snapshotPath);
    }
  }
  const receipts = await (request.writeUpdates ?? ((updates: PlannedUpdate[]) => defaultWrite(request.collection, updates)))(plan.updates);
  const failed = receipts.filter((receipt) => !receipt.success);
  const applied = receipts.filter((receipt) => receipt.success);
  lines.push(`applied: ${applied.length}`);
  lines.push(`failed: ${failed.length}`);
  for (const receipt of failed) lines.push(`failed-id: ${receipt.id} ${receipt.error}`);
  const confirmation = await confirmUpdates(request.collection, plan.updates, receipts);
  lines.push(`documents-after: ${confirmation.documentCount}`);
  for (const problem of confirmation.problems) lines.push(`confirm-failed: ${problem}`);
  if (failed.length || confirmation.problems.length || confirmation.documentCount !== parsed.documents.length) {
    lines.push("outcome: partial-failure");
    lines.push("Successful document updates were kept. Run the same apply again to finish the failed ids.");
    return finish(1, lines, snapshotPath);
  }
  lines.push("backfill: applied");
  const createdIds = new Set<string>();
  if (missing && missing.creates.length > 0) {
    const createReceipts = await defaultCreate(request.collection, missing.creates);
    const createFailed = createReceipts.filter((receipt) => !receipt.success);
    for (const receipt of createReceipts) {
      if (receipt.success) createdIds.add(receipt.id);
    }
    lines.push(`created: ${createReceipts.length - createFailed.length}`);
    lines.push(`create-failed: ${createFailed.length}`);
    for (const receipt of createFailed) lines.push(`create-failed-id: ${receipt.id} ${receipt.error}`);
    const createConfirmation = await confirmCreates(request.collection, missing.creates, createReceipts, parsed.documents.length);
    lines.push(`documents-after-create: ${createConfirmation.documentCount}`);
    for (const problem of createConfirmation.problems) lines.push(`create-confirm-failed: ${problem}`);
    if (createFailed.length || createConfirmation.problems.length) {
      lines.push("outcome: partial-failure");
      lines.push("Successful document updates were kept. Run the same apply again to finish the failed ids.");
      return finish(1, lines, snapshotPath);
    }
  }
  const comingSoonIdentities = records.flatMap((record) =>
    record.comingSoon.status === "established" && record.comingSoon.value === true ? [record.identity] : [],
  );
  const matchedComingSoon = comingSoonIdentities.filter((identity) => createdIds.has(identity) || (!plan.unmatchedSource.includes(identity) && !plan.duplicateSource.includes(identity) && !plan.duplicateIdentities.some((entry) => entry.identity === identity)));
  if (establishedComingSoon === 0) {
    lines.push("outcome: applied-without-coming-soon-membership");
    return finish(4, lines, snapshotPath);
  }
  if (matchedComingSoon.length === 0) {
    lines.push("outcome: applied-no-coming-soon-matches");
    lines.push(createdIds.size > 0
      ? "Created documents did not include an established Coming Soon slug."
      : "No indexed document had a unique slug for an established Coming Soon source row. Nothing was inserted.");
    return finish(4, lines, snapshotPath);
  }
  lines.push("outcome: applied");
  return finish(0, lines, snapshotPath);
}

async function applySchemaOnly(request: UpgradeRequest, lines: string[], assessment: FieldAssessment) {
  const read = await readCollection(request.collection);
  if (read.rejected) {
    lines.push(`rejected-lines: ${read.rejected}`);
    lines.push("outcome: unreadable-documents");
    return finish(1, lines);
  }
  const snapshotPath = request.snapshotPath as string;
  writeSnapshot(snapshotPath, snapshotOf(read.info, read.documents));
  lines.push(`snapshot: ${snapshotPath}`);
  if (assessment.add.length) {
    try {
      await request.collection.addFields(assessment.add);
    } catch (err) {
      lines.push("outcome: schema-write-failed");
      lines.push(err instanceof Error && !err.message.includes("://") ? err.message : "The schema update failed. Document values were not written.");
      return finish(1, lines, snapshotPath);
    }
    const after = assessTitleFields((await request.collection.retrieve()).fields ?? []);
    if (after.incompatible.length || after.add.length) {
      lines.push("outcome: schema-confirmation-failed");
      return finish(1, lines, snapshotPath);
    }
  }
  const afterExport = parseExport(await request.collection.exportDocuments());
  const populated = afterExport.documents.some((document) => "comingSoon" in document || "releaseDate" in document || "releaseOrdinal" in document);
  lines.push(`documents-after: ${afterExport.documents.length}`);
  lines.push(`values-populated: ${populated ? "yes" : "no"}`);
  lines.push("outcome: schema-only");
  lines.push("Schema-only apply does not make Coming Soon eligible. An empty Coming Soon result is not a completed backfill.");
  if (afterExport.documents.length !== read.documents.length) return finish(1, lines, snapshotPath);
  return finish(0, lines, snapshotPath);
}

async function restoreUpgrade(request: UpgradeRequest, lines: string[]) {
  const snapshotPath = request.snapshotPath as string;
  const snapshot = readSnapshot(snapshotPath);
  const current = parseExport(await request.collection.exportDocuments());
  if (current.rejected) {
    lines.push("outcome: unreadable-documents");
    return finish(1, lines);
  }
  const plan = planRestore(snapshot.documents, current.documents);
  lines.push(`restore-updates: ${plan.restores.length}`);
  lines.push(`restore-missing: ${plan.missingNow.length}`);
  lines.push(`restore-added: ${plan.addedSince.length}`);
  lines.push(`missing-ids: ${sampleList(plan.missingNow)}`);
  lines.push(`added-ids: ${sampleList(plan.addedSince)}`);
  lines.push("restore-scope: comingSoon, releaseDate, and releaseOrdinal only. Other fields, new documents, and removed documents are not rewritten.");
  const receipts = await (request.writeUpdates ?? ((updates: PlannedUpdate[]) => defaultWrite(request.collection, updates)))(plan.restores);
  const failed = receipts.filter((receipt) => !receipt.success);
  lines.push(`applied: ${receipts.length - failed.length}`);
  lines.push(`failed: ${failed.length}`);
  for (const receipt of failed) lines.push(`failed-id: ${receipt.id} ${receipt.error}`);
  const confirmation = await confirmUpdates(request.collection, plan.restores, receipts);
  lines.push(`documents-after: ${confirmation.documentCount}`);
  if (failed.length || confirmation.problems.length) {
    lines.push("outcome: partial-failure");
    return finish(1, lines);
  }
  lines.push("outcome: restored");
  return finish(0, lines);
}
