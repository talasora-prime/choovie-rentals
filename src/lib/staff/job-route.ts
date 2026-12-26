import { createHash, timingSafeEqual } from "node:crypto";
import type { JobResult } from "@/lib/rentals/jobs";

const digest = (value: string) => createHash("sha256").update(value).digest();

/** `Authorization: Bearer <JOBS_SECRET>`, compared in constant time. Never true while the secret is not set. */
export function hasJobsSecret(request: Request, secret = process.env.JOBS_SECRET?.trim()): boolean {
  const given = /^Bearer (.+)$/.exec(request.headers.get("authorization") ?? "")?.[1];
  return Boolean(secret) && timingSafeEqual(digest(given ?? ""), digest(secret ?? "")) && Boolean(given);
}

/** Counts only in the answer: it ends up in the server log. */
export async function answerJob<T>(request: Request, run: () => Promise<JobResult<T>>): Promise<Response> {
  const headers = { "Cache-Control": "no-store" };
  if (!hasJobsSecret(request)) return Response.json({ error: "Not found" }, { status: 404, headers });
  try {
    return Response.json(await run(), { headers });
  } catch (error) {
    console.error(`Job failed: ${error instanceof Error ? error.name : "unknown error"}`);
    return Response.json({ error: "The job failed. See the server log." }, { status: 500, headers });
  }
}
