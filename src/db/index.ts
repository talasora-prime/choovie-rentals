import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

type Database = ReturnType<typeof drizzle<typeof schema>>;

let client: Database | null = null;
let sqlClient: ReturnType<typeof postgres> | null = null;

/** The database, opened on first use so pages that don't need it never connect. */
export function db() {
  if (!client || !sqlClient) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL is not set. Copy .env.example to .env.");
    sqlClient = postgres(url, { max: 1 });
    client = drizzle(sqlClient, { schema });
  }
  return client;
}

/** Close the shared connection. Tests call this so the process can exit. */
export async function closeDb() {
  if (sqlClient) await sqlClient.end({ timeout: 1 });
  sqlClient = null;
  client = null;
}
