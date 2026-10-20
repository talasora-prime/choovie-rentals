import { asc, sql } from "drizzle-orm";
import { db } from "../db";
import { plans } from "../db/schema";

type Database = ReturnType<typeof db>;

export type FrameworkPlanRow = {
  slug: string;
  name: string;
};

export type FrameworkSample =
  | { status: "ready"; database: string; plans: FrameworkPlanRow[] }
  | { status: "empty"; database: string }
  | { status: "unavailable"; reason: string };

/** Read plan rows from Postgres. Static catalog data is never substituted. */
export async function readFrameworkSample(database?: Database): Promise<FrameworkSample> {
  try {
    const source = database ?? db();
    const identity = await source.execute<{ name: string }>(sql`select current_database() as name`);
    const databaseName = identity[0]?.name;
    if (!databaseName) return { status: "unavailable", reason: "The database name could not be read." };

    const rows = await source
      .select({ slug: plans.slug, name: plans.name })
      .from(plans)
      .orderBy(asc(plans.slug));

    if (rows.length === 0) return { status: "empty", database: databaseName };
    return { status: "ready", database: databaseName, plans: rows };
  } catch (error) {
    return { status: "unavailable", reason: safeReason(error) };
  }
}

function safeReason(error: unknown): string {
  const message = error instanceof Error ? error.message : "";
  if (message.includes("DATABASE_URL is not set")) return "DATABASE_URL is not set.";
  if (/relation ["']?plans["']? does not exist/i.test(message)) return "The plans table is not available.";
  return "The database could not be read.";
}
