import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { switchCodeAction, updateCodeAction } from "@/app/staff/_actions/upkeep";
import { lastDay, LimitFields, stateLabel } from "@/components/staff/codes/CodeFields";
import { Facts, Pager, StaffHead, Status, Table } from "@/components/staff/parts";
import { DialogAction, QuickAction } from "@/components/staff/titles/StaffAction";
import "@/components/staff/titles/titles.css";
import { EmptyState } from "@/components/ui/Notice";
import { now } from "@/lib/clock";
import { requireStaff } from "@/lib/staff/access";
import { codeStamp, readCode } from "@/lib/staff/codes";
import { dayText, timeText } from "@/lib/staff/format";
import { pageOf, type Search } from "@/lib/staff/paging";
import { codeState } from "@/lib/staff/people";

export const metadata: Metadata = { title: "Discount code" };

export default async function CodePage({ params, searchParams }: { params: Promise<{ code: string }>; searchParams: Promise<Search> }) {
  await requireStaff();
  const search = await searchParams;
  const found = await readCode(decodeURIComponent((await params).code), pageOf(search));
  if (!found) notFound();
  const { code, uses } = found;
  const state = codeState(code, now());
  const last = lastDay(code);
  return (
    <>
      <Link className="st-link" href="/staff/codes">All codes</Link>
      <StaffHead
        title={code.code}
        action={
          <div className="st-row">
            <DialogAction action={updateCodeAction} values={{ codeId: code.id, seen: codeStamp(code) }} button="Change days and limit" title={`Change ${code.code}`} submit="Save"><LimitFields code={code} /></DialogAction>
            <QuickAction key={String(code.active)} action={switchCodeAction} undoAction={switchCodeAction} values={{ codeId: code.id, active: code.active ? "no" : "yes" }} button={code.active ? "Switch off" : "Switch on"} />
          </div>
        }
      />
      <Facts
        rows={[
          ["State", <Status key="state" tone={state === null ? "good" : "plain"}>{stateLabel(state)}</Status>], ["Discount", `${code.percentOff}% off the first month`],
          ["Used", `${code.uses}${code.maxUses === null ? ", no limit" : ` of ${code.maxUses}`}`], ["First day", code.startsAt ? dayText(code.startsAt) : null], ["Last day", last ? dayText(last) : null],
          ["Note", code.description], ["Made on", dayText(code.createdAt)],
        ]}
      />
      <h2 className="st-h2">Who used it</h2>
      {uses.rows.length === 0 ? <EmptyState title="Nobody yet">Members who start a plan with {code.code} appear here.</EmptyState> : (
        <>
          <Table label="Members who used the code" head={["Member", "When"]}>
            {uses.rows.map((use) => (
              <tr key={use.memberId} className="cat-row">
                <td><div className="cat-name"><div><Link className="st-link" href={`/staff/members/${use.memberId}`} prefetch={false}>{use.name}</Link><small>{use.email}</small></div></div></td>
                <td className="st-dim">{timeText(use.at)}</td>
              </tr>
            ))}
          </Table>
          <Pager path={`/staff/codes/${code.code}`} search={search} list={uses} what={["member", "members"]} />
        </>
      )}
    </>
  );
}
