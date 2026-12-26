import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { hideQueryValues } from "./errors";
import * as schema from "./schema";

hideQueryValues();

type Database = ReturnType<typeof drizzle<typeof schema>>;

/** The database or an open transaction. Inside a transaction, always pass `tx` on: db() would take a second connection. */
export type Tx = Parameters<Parameters<Database["transaction"]>[0]>[0];
export type DbOrTx = Database | Tx;

let client: Database | null = null;
let sqlClient: ReturnType<typeof postgres> | null = null;

/** The database, opened on first use so pages that don't need it never connect. */
export function db() {
  if (!client || !sqlClient) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL is not set. Copy .env.example to .env.");
    sqlClient = postgres(url, { max: Number(process.env.DATABASE_POOL) || 10 });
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
