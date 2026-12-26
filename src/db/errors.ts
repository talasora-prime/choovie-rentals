import { PgPreparedQuery } from "drizzle-orm/pg-core";

const KINDS = ["select", "insert", "update", "delete", "with"];

/**
 * What the site sees of a failed query: its kind and the error code. Drizzle and Postgres put the query's values in their errors
 * (names, addresses, tokens), and Next.js writes every error it catches to the log.
 */
export class DatabaseError extends Error {
  readonly code: string;
  /** The broken rule, for brokenUniqueRule(). Not enumerable, so a log doesn't print it. */
  declare readonly constraint_name?: string;

  constructor(query: string, cause: unknown) {
    const { code, constraint_name: rule } = (cause ?? {}) as { code?: unknown; constraint_name?: unknown };
    const word = /^\W*(\w+)/.exec(query)?.[1]?.toLowerCase() ?? "";
    const known = typeof code === "string" && /^[A-Z0-9_]{1,40}$/.test(code) ? code : "no code";
    super(`Database ${KINDS.includes(word) ? word : "query"} failed (${known})`);
    this.name = "DatabaseError";
    this.code = known;
    Object.defineProperty(this, "constraint_name", { value: typeof rule === "string" ? rule : undefined, enumerable: false });
  }
}

type Run = (query: string, params: unknown[], work: () => Promise<unknown>) => Promise<unknown>;
const done = Symbol.for("choovie.hideQueryValues");

/**
 * Every query of Drizzle passes queryWithCache, also inside a transaction, so this one place covers them all.
 * It is not a public part of Drizzle: tests/platform/db-errors.test.ts fails when an update moves it.
 */
export function hideQueryValues(): void {
  const proto = PgPreparedQuery.prototype as unknown as { queryWithCache: Run; [done]?: true };
  if (proto[done]) return;
  const run = proto.queryWithCache;
  if (typeof run !== "function") throw new Error("Drizzle changed: src/db/errors.ts must find a new place to hide query values.");
  proto.queryWithCache = async function (query, params, work) {
    try {
      return await run.call(this, query, params, work);
    } catch (error) {
      throw new DatabaseError(query, (error as { cause?: unknown } | null)?.cause ?? error);
    }
  };
  proto[done] = true;
}
