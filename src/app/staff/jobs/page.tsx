import type { Metadata } from "next";
import { runDailyAction } from "@/app/staff/_actions/upkeep";
import { StaffHead, Status, Table } from "@/components/staff/parts";
import { DialogAction } from "@/components/staff/titles/StaffAction";
import "@/components/staff/titles/titles.css";
import { EmptyState, Notice } from "@/components/ui/Notice";
import { now, shopDay } from "@/lib/clock";
import { dailyIsLate } from "@/lib/rentals/jobs";
import { requireStaff } from "@/lib/staff/access";
import { dailyPreview, type DailyPreview } from "@/lib/staff/daily-preview";
import { timeText } from "@/lib/staff/format";
import { runSentence, runState } from "@/lib/staff/job-words";
import { readServerState } from "@/lib/staff/server-check";
import { emailsLeaveTheSite, listRuns } from "@/lib/staff/people";

export const metadata: Metadata = { title: "Jobs" };

const NAMES: Record<string, string> = { daily: "Daily job", emails: "Emails and search", server: "Server check" };
const some = (n: number, one: string, many: string) => (n === 1 ? `1 ${one}` : `${n} ${many}`);

export default async function JobsPage() {
  const staff = await requireStaff();
  const at = now();
  const [runs, daily, preview, server] = await Promise.all([listRuns(), dailyIsLate(at), dailyPreview(at), readServerState(at)]);
  return (
    <>
      <StaffHead
        title="Jobs"
        action={
          staff.role === "admin" ? (
            <DialogAction action={runDailyAction} button="Run the daily job now" title="Run the daily job now?" submit="Yes, run it now" submitLook="danger"><WhatHappens preview={preview} /></DialogAction>
          ) : <span className="st-dim">Only an admin can run the daily job by hand.</span>
        }
      >
        The daily job runs by itself at 10:00 a.m. Milwaukee time. It renews plans, sends return reminders and charges fees that are due.
      </StaffHead>
      <div className="cat-notes">
        {server.problems.length ? <Notice tone="bad" title="The server needs a look"><ul className="list-disc pl-5">{server.problems.map((problem) => <li key={problem}>{problem}</li>)}</ul>Tell whoever looks after the server.</Notice>
          : server.silent ? <Notice tone="warn" title="The server check has stopped">It last ran on {timeText(server.at!)}. It looks at the site, the backups and the disk every 10 minutes. Tell whoever looks after the server.</Notice>
          : server.at ? <Notice tone="good" title="The server is fine">Site, backups and disk were checked on {timeText(server.at)}.</Notice> : null}
        {daily.late ? <Notice tone="bad" title="The daily job is late">{daily.last ? `It last finished on ${timeText(daily.last)}.` : `Its first run was due${daily.due ? ` on ${timeText(daily.due)}` : ""}.`} Reminders, renewals and fees wait until it runs. Tell whoever looks after the server.</Notice>
          : daily.last ? <Notice tone="good" title="Running on time">The daily job last finished on {timeText(daily.last)}.</Notice>
          : <Notice title={daily.due ? `First run: ${shopDay(daily.due) === shopDay(at) ? "today" : "tomorrow"} at 10:00 a.m.` : "The daily job has not run yet"}>Reminders, renewals and fees start with it.</Notice>}
      </div>
      {runs.length === 0 ? <EmptyState title="No runs yet">Each run and what it did appears here.</EmptyState> : (
        <Table label="Last runs" head={["Started", "Job", "Result", "What it did"]}>
          {runs.map((run) => {
            const state = runState(run, at);
            return (
              <tr key={run.id}>
                <td className="st-num">{timeText(run.startedAt)}</td>
                <td>{NAMES[run.job] ?? run.job}</td>
                <td><Status tone={state.tone}>{state.label}</Status></td>
                <td>{runSentence(run)}</td>
              </tr>
            );
          })}
        </Table>
      )}
    </>
  );
}

function WhatHappens({ preview }: { preview: DailyPreview }) {
  const { plans, ending, fees, boxes, emails } = preview;
  return (
    <>
      <p>This does the same as the run at 10:00 a.m. Nothing happens twice: what is done now is skipped then. Payments and emails can&apos;t be taken back.</p>
      <p>Right now it would:</p>
      <ul className="list-disc pl-5">
        <li>{plans ? `try to renew ${some(plans, "plan", "plans")} and charge the monthly price` : "renew no plans"}</li>
        {ending ? <li>end {some(ending, "cancelled plan", "cancelled plans")}</li> : null}
        <li>{fees ? `charge ${some(fees, "fee", "fees")} the members were emailed about` : "charge no fees"}</li>
        <li>{boxes ? `check the return date of ${some(boxes, "box", "boxes")} and write reminders or fee notices that are due` : "check no boxes, because none is with a member"}</li>
        <li>{emailsLeaveTheSite() ? `send ${some(emails, "waiting email", "waiting emails")}` : "keep all emails here, because email delivery is off"}</li>
      </ul>
    </>
  );
}
