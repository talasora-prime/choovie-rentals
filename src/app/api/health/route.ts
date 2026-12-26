// GET /api/health: is this release working? Used by Docker, deploy/deploy.sh and the outside check.
// Without the database nothing works: 503. Without search the catalog falls back to the database: 200 and "degraded".
// "payments": "off" means the settings are wrong. The start-up log says what is wrong, this public address does not.
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { paymentsState } from "@/lib/payments/mode";

export const dynamic = "force-dynamic";

const TIMEOUT_MS = 2000;
type State = "ok" | "down" | "off";

async function works(check: () => Promise<unknown>): Promise<State> {
  let timer: NodeJS.Timeout | undefined;
  const tooSlow = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error("too slow")), TIMEOUT_MS); });
  try {
    await Promise.race([check(), tooSlow]);
    return "ok";
  } catch {
    return "down";
  } finally {
    clearTimeout(timer);
  }
}

async function searchWorks(): Promise<State> {
  const { TYPESENSE_API_KEY, TYPESENSE_PROTOCOL = "http", TYPESENSE_HOST = "localhost", TYPESENSE_PORT = "8108" } = process.env;
  if (!TYPESENSE_API_KEY) return "off";
  return works(async () => {
    const response = await fetch(`${TYPESENSE_PROTOCOL}://${TYPESENSE_HOST}:${TYPESENSE_PORT}/health`, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    const body = (await response.json()) as { ok?: boolean };
    if (!body.ok) throw new Error("search is not ready");
  });
}

export async function GET() {
  const [database, search] = await Promise.all([works(async () => db().execute(sql`select 1`)), searchWorks()]);
  const payments = paymentsState().mode;
  const status = database === "down" ? "down" : search === "down" || payments === "off" ? "degraded" : "ok";
  return Response.json(
    { status, database, search, payments, commit: process.env.APP_COMMIT || "development" },
    { status: status === "down" ? 503 : 200, headers: { "Cache-Control": "no-store" } },
  );
}
