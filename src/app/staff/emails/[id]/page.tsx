import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { sendAgainAction } from "@/app/staff/_actions/upkeep";
import { PreviewLine } from "@/components/staff/logs/PreviewLine";
import { emailName, EMAIL_STATE } from "@/components/staff/logs/words";
import { Facts, StaffHead, Status, Tabs } from "@/components/staff/parts";
import { QuickAction } from "@/components/staff/titles/StaffAction";
import "@/components/staff/titles/titles.css";
import { Notice } from "@/components/ui/Notice";
import { requireStaff } from "@/lib/staff/access";
import { timeText } from "@/lib/staff/format";
import { pick, type Search } from "@/lib/staff/paging";
import { readEmail } from "@/lib/staff/people";

export const metadata: Metadata = { title: "Email" };

export default async function EmailPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Search> }) {
  await requireStaff();
  const [{ id }, search] = [await params, await searchParams];
  const email = await readEmail(id);
  if (!email) notFound();
  const view = pick(search, "view", ["html", "text"] as const);
  const state = EMAIL_STATE[email.status];
  return (
    <>
      <StaffHead title={email.subject} trail={[{ href: "/staff/emails", label: "Emails" }]} action={email.status === "failed" ? <QuickAction action={sendAgainAction} values={{ emailId: email.id }} button="Send again" /> : null} />
      <PreviewLine />
      <Facts
        rows={[
          ["To", email.memberId ? <Link key="to" className="st-link" href={`/staff/members/${email.memberId}`}>{email.to}</Link> : email.to], ["Kind", emailName(email.kind)],
          ["State", <Status key="state" tone={state?.tone}>{state?.label ?? email.status}</Status>], ["Written", timeText(email.createdAt)], ["Sent", email.sentAt ? timeText(email.sentAt) : null],
          ["Tries", email.attempts || null], [email.status === "failed" ? "Why it failed" : "Note", email.lastError],
        ]}
      />
      {email.kind === "password_reset" ? <div className="cat-notes" style={{ marginTop: 14 }}><Notice title="The link is not shown">Only the member gets it. With it, anyone could take over the account.</Notice></div> : null}
      {email.kind === "welcome" || email.kind === "confirm_email" ? <div className="cat-notes" style={{ marginTop: 14 }}><Notice title="The link to confirm is not shown">Only the member gets it. It proves that the address is theirs.</Notice></div> : null}
      <div style={{ marginTop: 18 }}>
        <Tabs path={`/staff/emails/${email.id}`} search={search} name="view" current={view} tabs={[{ value: "html", label: "As the reader sees it" }, { value: "text", label: "Text only" }]} />
      </div>
      {!email.mail.html ? (
        <Notice tone="bad" title="This email cannot be shown">Its template or its data is broken.</Notice>
      ) : view === "text" ? (
        <pre className="cat-mail-text">{email.mail.text}</pre>
      ) : (
        // Empty sandbox: no scripts, no forms, no way to reach this page or open a link.
        <iframe className="cat-mail" title={`Email: ${email.subject}`} sandbox="" srcDoc={email.mail.html} />
      )}
    </>
  );
}
