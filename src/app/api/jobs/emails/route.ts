import { runEmails } from "@/lib/rentals/jobs";
import { answerJob } from "@/lib/staff/job-route";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export const POST = (request: Request) => answerJob(request, () => runEmails());
