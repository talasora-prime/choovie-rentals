// Read-only counts for the frozen demo slugs: node --import tsx scripts/catalog-demo-report.ts
// Prints scoped-present, scoped-missing, coming-soon, dated, conflicts, richer, and unrelated.
import postgres from "postgres";
import { summarizeCatalogDemo, type CatalogDemoStoredRow } from "../src/lib/catalog-demo-data";

function safeMessage(err: unknown) {
  const message = err instanceof Error ? err.message : "";
  if (!message || message.includes("://") || /postgres(ql)?:/i.test(message) || message.includes("DATABASE_URL")) {
    return "The catalog could not be read.";
  }
  return message;
}

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("The catalog source is not configured.");
  const sql = postgres(url, { max: 1, connect_timeout: 5 });
  try {
    const loaded = await sql.begin("read only", (tx) => tx<Array<{
      slug: string;
      name: string;
      year: number | null;
      synopsis: string | null;
      rating: string | null;
      genres: string[] | null;
      coming_soon: boolean;
      release_date_text: string | null;
    }>>`
      select slug, name, year, synopsis, rating, genres, coming_soon, release_date::text as release_date_text
      from titles
    `);
    const rows: CatalogDemoStoredRow[] = loaded.map((row) => ({
      slug: row.slug,
      name: row.name,
      year: row.year,
      synopsis: row.synopsis,
      rating: row.rating,
      genres: row.genres,
      comingSoon: row.coming_soon,
      releaseDateText: row.release_date_text,
    }));
    const summary = summarizeCatalogDemo(rows);
    console.log(`scoped-present: ${summary.scopedPresent}`);
    console.log(`scoped-missing: ${summary.scopedMissing}`);
    console.log(`coming-soon: ${summary.comingSoon}`);
    console.log(`dated: ${summary.dated}`);
    console.log(`conflicts: ${summary.conflicts}`);
    console.log(`richer: ${summary.richer}`);
    console.log(`unrelated: ${summary.unrelated}`);
  } finally {
    await sql.end({ timeout: 1 });
  }
}

main().catch((err) => {
  console.error(safeMessage(err));
  process.exit(1);
});
