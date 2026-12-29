import { answerJob } from "@/lib/staff/job-route";
import { problemsIn, saveServerCheck } from "@/lib/staff/server-check";

export const dynamic = "force-dynamic";

/** What deploy/watch.sh found on the server. */
export const POST = (request: Request) => answerJob(request, async () => saveServerCheck(problemsIn(await request.json().catch(() => null))));
