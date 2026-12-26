// Applies the SQL migrations in drizzle/ to DATABASE_URL: npm run db:migrate
// In Docker Compose the `migrate` service runs this before the site starts.
// After you change src/db/schema.ts, run `npm run db:generate` and commit the new file in drizzle/.
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set. Copy .env.example to .env.");
  const sql = postgres(url, { max: 1 });
  await migrate(drizzle(sql), { migrationsFolder: "drizzle" });
  await sql.end();
  console.log("Migrations applied.");
}

main().catch((err) => {
  // Not the whole error: Postgres puts the values of a refused row in its `detail`.
  const { message, code } = (err?.cause ?? err) as { message?: string; code?: string };
  console.error(`Migrations failed: ${message ?? "unknown error"}${code ? ` (${code})` : ""}`);
  process.exit(1);
});
