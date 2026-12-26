import type { Metadata } from "next";
import Link from "next/link";
import { PLAN_STATE } from "@/components/staff/logs/words";
import { Pager, SearchForm, StaffHead, Status, Table, Tabs } from "@/components/staff/parts";
import { FocusSearch } from "@/components/staff/titles/FocusSearch";
import "@/components/staff/titles/titles.css";
import { EmptyState } from "@/components/ui/Notice";
import { requireStaff } from "@/lib/staff/access";
import { dayText } from "@/lib/staff/format";
import { pausedForReturns } from "@/lib/staff/members";
import { one, pageOf, pick, type Search } from "@/lib/staff/paging";
import { listMembers, MEMBER_FILTERS, type MemberFilter } from "@/lib/staff/people";

export const metadata: Metadata = { title: "Members" };

const PATH = "/staff/members";
const TABS: Record<MemberFilter, string> = { all: "All", active: "Active plan", paused: "Plan paused", "no-plan": "No plan", late: "Shipping paused", staff: "Staff" };

export default async function MembersPage({ searchParams }: { searchParams: Promise<Search> }) {
  await requireStaff();
  const search = await searchParams;
  const q = one(search, "q");
  const show = pick(search, "show", MEMBER_FILTERS);
  const late = await pausedForReturns();
  const list = await listMembers(q, show, pageOf(search), [...late.keys()]);
  return (
    <>
      <StaffHead title="Members">Everyone with an account: plan, boxes and what needs attention.</StaffHead>
      <SearchForm path={PATH} search={search} label="Name, username or email" keep={["show"]} />
      <FocusSearch />
      <Tabs path={PATH} search={search} name="show" current={show} tabs={MEMBER_FILTERS.map((value) => ({ value, label: TABS[value], count: value === "late" ? late.size : undefined }))} />
      {list.rows.length === 0 ? (
        <EmptyState title={q ? `No members match "${q}"` : "Nobody here"} action={<Link className="st-link" href={PATH}>Show all members</Link>}>
          {q ? "Check the spelling, or try the email address." : show === "late" ? "No return is late. Every member can get new boxes." : "No member fits this filter right now."}
        </EmptyState>
      ) : (
        <Table label="Members" head={["Member", "Plan", { text: "Boxes now", className: "st-wide" }, { text: "Member since", className: "st-wide" }]}>
          {list.rows.map((member) => {
            const plan = member.planStatus ? PLAN_STATE[member.planStatus] : null;
            const boxes = late.get(member.id);
            return (
              <tr key={member.id} className="cat-row">
                <td>
                  <div className="cat-name"><div>
                    <Link className="st-link" href={`${PATH}/${member.id}`} prefetch={false}>{member.name}</Link>
                    <small>{member.email}{member.role === "member" ? "" : `, ${member.role}`}</small>
                  </div></div>
                </td>
                <td>
                  {plan ? <Status tone={plan.tone}>{member.plan}{member.planStatus === "paused" ? ", paused" : member.ending ? ", ending" : ""}</Status> : <span className="st-dim">No plan</span>}
                  {boxes ? <div><Status tone="bad">Shipping paused, box {boxes.join(" and ")}</Status></div> : null}
                </td>
                <td className="st-wide st-num">{member.liveBoxes || <span className="st-dim">0</span>}</td>
                <td className="st-wide st-dim">{dayText(member.createdAt)}</td>
              </tr>
            );
          })}
        </Table>
      )}
      <Pager path={PATH} search={search} list={list} what={["member", "members"]} />
    </>
  );
}
