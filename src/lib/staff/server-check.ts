// What the server's own check found (deploy/watch.sh, every 10 minutes), for staff. One row a day in job_runs, so the table stays small.
import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { jobRuns } from "@/db/schema";
import { now, shopDay } from "@/lib/clock";
import type { JobResult } from "@/lib/rentals/jobs";
import { cleanText } from "@/lib/text";

export const SERVER_JOB = "server";
/** Six checks missed. */
const SILENT_MS = 60 * 60_000;

export function problemsIn(body: unknown): string[] {
  const list = (body as { problems?: unknown } | null)?.problems;
  return Array.isArray(list) ? list.map((item) => cleanText(item).slice(0, 200)).filter(Boolean).slice(0, 20) : [];
}

export async function saveServerCheck(problems: string[]): Promise<JobResult<{ problems: number }>> {
  const at = now();
  const today = and(eq(jobRuns.job, SERVER_JOB), eq(jobRuns.forDay, shopDay(at)));
  const values = { finishedAt: at, result: { problems } };
  const saved = await db().update(jobRuns).set(values).where(today).returning({ id: jobRuns.id });
  if (saved.length === 0) await db().insert(jobRuns).values({ job: SERVER_JOB, forDay: shopDay(at), startedAt: at, ...values });
  return { ran: true, result: { problems: problems.length } };
}

/** `silent`: the check ran before and has stopped. A workstation never had one, and that is no problem. */
export type ServerState = { problems: string[]; silent: boolean; at: Date | null };

export async function readServerState(at: Date = now()): Promise<ServerState> {
  const [row] = await db().select().from(jobRuns).where(eq(jobRuns.job, SERVER_JOB)).orderBy(desc(jobRuns.startedAt)).limit(1);
  if (!row?.finishedAt) return { problems: [], silent: false, at: null };
  return { problems: problemsIn(row.result), silent: at.getTime() - row.finishedAt.getTime() > SILENT_MS, at: row.finishedAt };
}
