// Dry-run by default. TYPESENSE_FIELD_UPGRADE=apply writes, and restore copies the
// snapshotted comingSoon, releaseDate, and releaseOrdinal values back.
// This does not drop fields or documents. Dropping a field removes that field from
// every document, so it is not a rollback. Pages never call this script.
//
// Do not point an apply at a shared or staging collection unless that run was reviewed.
// Postgres apply creates missing documents for the frozen demo slugs with import action create.
import path from "node:path";
import { fileURLToPath } from "node:url";
import postgres from "postgres";
import { titles } from "../src/lib/catalog";
import { catalogDemoSlugs } from "../src/lib/catalog-demo-data";
import { auditPostgresRows, runUpgrade, type PostgresTitleRow, type UpgradeCollection, type UpgradeField } from "../src/lib/catalog-upgrade";
import { search, titlesCollection } from "../src/lib/search";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function safeMessage(err: unknown) {
  const message = err instanceof Error ? err.message : "search upgrade failed";
  if (message.includes("://") || /postgres(ql)?:/i.test(message)) return "The catalog source could not be read.";
  return message;
}

function loopback(host: string) {
  return host === "127.0.0.1" || host === "localhost" || host === "::1";
}

function adapt(client: ReturnType<typeof search>): UpgradeCollection {
  const collection = client.collections(titlesCollection.name);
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
    async createDocuments(documents) {
      const result = await collection.documents().import([...documents], { action: "create", throwOnFail: false, return_id: true });
      return result.map((row) => ({ success: row.success === true, id: row.id, error: row.success ? undefined : row.error }));
    },
  };
}

async function loadPostgres() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set. Postgres was not read and sample rows were not substituted.");
  const sql = postgres(url, { max: 1, connect_timeout: 5 });
  try {
    const loaded = await sql<Array<{
      slug: string;
      name: string;
      kind: string;
      year: number | null;
      genres: string[] | null;
      rating: string | null;
      coming_soon: boolean;
      release_date_text: string | null;
    }>>`
      select slug, name, kind, year, genres, rating, coming_soon, release_date::text as release_date_text from titles
    `;
    const rows: PostgresTitleRow[] = loaded.map((row) => ({
      slug: row.slug,
      name: row.name,
      kind: row.kind,
      year: row.year,
      genres: row.genres ?? [],
      rating: row.rating,
      comingSoon: row.coming_soon,
      releaseDateText: row.release_date_text,
    }));
    return { audit: auditPostgresRows(rows), rows };
  } finally {
    await sql.end({ timeout: 1 });
  }
}

async function main() {
  const requested = process.env.TYPESENSE_FIELD_UPGRADE;
  if (requested && requested !== "apply" && requested !== "restore") {
    console.error("TYPESENSE_FIELD_UPGRADE must be apply, restore, or unset for a dry run.");
    process.exit(2);
  }
  const sourceName = process.env.TYPESENSE_BACKFILL_SOURCE ?? "none";
  if (sourceName !== "none" && sourceName !== "postgres" && sourceName !== "known-sample") {
    console.error("TYPESENSE_BACKFILL_SOURCE must be postgres, known-sample, or unset.");
    process.exit(2);
  }
  const mode = requested === "apply" || requested === "restore" ? requested : "dry-run";
  const source = mode === "restore" ? "none" : sourceName;
  const postgresSource = source === "postgres" ? await loadPostgres() : undefined;
  const report = await runUpgrade({
    mode,
    source,
    postgresAudit: postgresSource?.audit,
    postgresRows: postgresSource?.rows,
    allowedSlugs: postgresSource ? catalogDemoSlugs : undefined,
    knownSampleDemo: process.env.TYPESENSE_KNOWN_SAMPLE_DEMO === "local",
    knownSampleTitles: titles,
    snapshotPath: process.env.TYPESENSE_UPGRADE_SNAPSHOT,
    repoRoot,
    loopback: loopback(process.env.TYPESENSE_HOST ?? "localhost"),
    reviewed: process.env.TYPESENSE_UPGRADE_REVIEWED === "yes",
    collection: adapt(search()),
  });
  for (const line of report.lines) console.log(line);
  process.exit(report.exitCode);
}

main().catch((err) => {
  console.error(safeMessage(err));
  process.exit(1);
});
