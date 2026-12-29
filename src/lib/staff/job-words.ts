// What a job run did, in words. Unknown numbers are still shown with their own name, so nothing is hidden.
import type { RunRow } from "./people";

/** A run without an end after this long was cut off. */
const LONGEST_RUN_MS = 15 * 60_000;

const WORDS: Record<string, [one: string, many: string]> = {
  plansEnded: ["plan ended", "plans ended"], plansRenewed: ["plan renewed", "plans renewed"], renewalsFailed: ["renewal failed", "renewals failed"],
  reminders: ["return reminder", "return reminders"], overdue: ["late return", "late returns"], labelFees: ["label fee notice", "label fee notices"], purchases: ["box counted as purchased", "boxes counted as purchased"], toDecide: ["box with missing discs to decide", "boxes with missing discs to decide"],
  charged: ["fee charged", "fees charged"], chargesFailed: ["charge failed", "charges failed"], waived: ["fee waived", "fees waived"], unanswered: ["payment without an answer", "payments without an answer"],
  searchTitles: ["title corrected in the search", "titles corrected in the search"],
  errors: ["error", "errors"], held: ["email held here", "emails held here"], sent: ["email sent", "emails sent"], retry: ["email to try again", "emails to try again"], failed: ["email failed", "emails failed"],
};
type Counts = Record<string, unknown>;

function counts(result: Counts): string[] {
  return Object.entries(result).flatMap(([key, value]) => {
    if (value && typeof value === "object") return counts(value as Counts);
    if (typeof value !== "number" || value === 0) return [];
    const words = WORDS[key];
    return [`${value} ${words ? words[value === 1 ? 0 : 1] : key}`];
  });
}

export function runSentence(run: Pick<RunRow, "finishedAt" | "result">): string {
  if (!run.finishedAt) return "No result was saved.";
  const { problems } = (run.result ?? {}) as { problems?: unknown };
  if (Array.isArray(problems)) return problems.length ? problems.join(". ") : "Everything was fine at the last look.";
  return counts((run.result ?? {}) as Counts).join(", ") || "Nothing was due.";
}

export function runState(run: Pick<RunRow, "startedAt" | "finishedAt" | "result">, at: Date): { label: string; tone: "good" | "warn" | "bad" | "plain" } {
  if (!run.finishedAt) return at.getTime() - run.startedAt.getTime() > LONGEST_RUN_MS ? { label: "Stopped before the end", tone: "bad" } : { label: "Running", tone: "plain" };
  const result = (run.result ?? {}) as Counts;
  if (Array.isArray(result.problems) && result.problems.length) return { label: "Look at this", tone: "bad" };
  if (Number(result.errors)) return { label: "With errors", tone: "bad" };
  const mail = (result.emails && typeof result.emails === "object" ? result.emails : result) as Counts;
  return [result.renewalsFailed, result.chargesFailed, result.unanswered, mail.failed].some((n) => Number(n)) ? { label: "Look at this", tone: "warn" } : { label: "Done", tone: "good" };
}
