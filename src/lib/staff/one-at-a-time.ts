import postgres from "postgres";

/**
 * Run `work` only when nobody else, in any process, runs the same name. Answers null when it is busy.
 * The lock lives on its own connection, so the normal connection stays free, and it ends when the process dies.
 */
export async function oneAtATime<T>(name: string, work: () => Promise<T>): Promise<T | null> {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set.");
  const lock = postgres(url, { max: 1 });
  try {
    const [row] = await lock`select pg_try_advisory_lock(hashtext(${name}), 2) as free`;
    return row?.free ? await work() : null;
  } finally {
    await lock.end({ timeout: 1 });
  }
}
