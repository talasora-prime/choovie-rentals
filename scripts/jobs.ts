// Scheduled work from a shell: npm run jobs -- daily|emails. The same as POST /api/jobs/daily and /api/jobs/emails.
import { closeDb } from "../src/db";
import { runDaily, runEmails } from "../src/lib/rentals/jobs";

async function main() {
  const job = process.argv[2] ?? "daily";
  if (job !== "daily" && job !== "emails") throw new Error("Use: npm run jobs -- daily|emails");
  console.log(JSON.stringify(job === "daily" ? await runDaily() : await runEmails()));
  await closeDb();
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
