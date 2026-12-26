import type { Metadata } from "next";
import Link from "next/link";
import { PreviewLine } from "@/components/staff/logs/PreviewLine";
import { emailName, EMAIL_NAMES, EMAIL_STATE } from "@/components/staff/logs/words";
import { Pager, StaffHead, Status, Table, Tabs } from "@/components/staff/parts";
import "@/components/staff/titles/titles.css";
import { Button } from "@/components/ui/Button";
import { SelectField, TextField } from "@/components/ui/Field";
import { EmptyState } from "@/components/ui/Notice";
import { requireStaff } from "@/lib/staff/access";
import { timeText } from "@/lib/staff/format";
import { one, pageOf, pick, type Search } from "@/lib/staff/paging";
import { listEmails, MAIL_FILTERS } from "@/lib/staff/people";

export const metadata: Metadata = { title: "Emails" };

const PATH = "/staff/emails";
const TABS = { all: "All", held: "Held here", queued: "Waiting", sent: "Sent", failed: "Failed" } as const;

export default async function EmailsPage({ searchParams }: { searchParams: Promise<Search> }) {
  await requireStaff();
  const search = await searchParams;
  const [show, kind, q] = [pick(search, "show", MAIL_FILTERS), one(search, "kind"), one(search, "q")];
  const list = await listEmails(show, kind, q, pageOf(search));
  return (
    <>
      <StaffHead title="Emails">Every email the shop wrote, newest first, and whether it went out.</StaffHead>
      <PreviewLine />
      <form action={PATH} role="search" aria-label="Emails" className="st-search">
        {show === "all" ? null : <input type="hidden" name="show" value={show} />}
        <TextField key={`q-${q}`} label="To (email address)" type="search" name="q" defaultValue={q} autoComplete="off" />
        <SelectField key={`kind-${kind}`} label="Kind" name="kind" defaultValue={kind}>
          <option value="">All kinds</option>
          {Object.entries(EMAIL_NAMES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </SelectField>
        <Button type="submit">Search</Button>
      </form>
      <Tabs path={PATH} search={search} name="show" current={show} tabs={MAIL_FILTERS.map((value) => ({ value, label: TABS[value] }))} />
      {list.rows.length === 0 ? (
        <EmptyState title="No emails here" action={q || kind || show !== "all" ? <Link className="st-link" href={PATH}>Show all emails</Link> : undefined}>Emails appear here as soon as an order, a box or a question asks for one.</EmptyState>
      ) : (
        <Table label="Emails" head={["Subject", { text: "Kind", className: "st-wide" }, "State", { text: "Written", className: "st-wide" }]}>
          {list.rows.map((mail) => (
            <tr key={mail.id} className="cat-row">
              <td><div className="cat-name"><div><Link className="st-link" href={`${PATH}/${mail.id}`} prefetch={false}>{mail.subject}</Link><small>To {mail.to}</small></div></div></td>
              <td className="st-wide">{emailName(mail.kind)}</td>
              <td><Status tone={EMAIL_STATE[mail.status]?.tone}>{EMAIL_STATE[mail.status]?.label ?? mail.status}</Status></td>
              <td className="st-wide st-dim">{timeText(mail.createdAt)}</td>
            </tr>
          ))}
        </Table>
      )}
      <Pager path={PATH} search={search} list={list} what={["email", "emails"]} />
    </>
  );
}
