import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm } from "@/components/staff/ActionForm";
import { FeeState } from "@/components/staff/labels";
import { Pager, StaffHead, Table, Tabs } from "@/components/staff/parts";
import { TextField } from "@/components/ui/Field";
import { EmptyState } from "@/components/ui/Notice";
import { dollars } from "@/lib/plans";
import { NOTICE_HOURS } from "@/lib/rentals/rules";
import { requireStaff } from "@/lib/staff/access";
import { dayText } from "@/lib/staff/format";
import { pageOf, pick, type Search } from "@/lib/staff/paging";
import { FEE_FILTERS, listFees, type FeeRow } from "@/lib/staff/people";
import { approveFeeAction, retryFeeAction, waiveFeeAction } from "../_actions/office";

export const metadata: Metadata = { title: "Fees" };

const TABS: Record<(typeof FEE_FILTERS)[number], string> = { pending: "To decide", failed: "Failed", notified: "Charge follows", charged: "Charged", waived: "Waived", all: "All" };
const EMPTY: Record<(typeof FEE_FILTERS)[number], string> = {
  pending: "No damage fee waits for you", failed: "Every payment went through", notified: "No charge is on its way", charged: "Nothing was charged yet", waived: "Nothing was waived yet", all: "No fees yet",
};

export default async function FeesPage({ searchParams }: { searchParams: Promise<Search> }) {
  await requireStaff();
  const search = await searchParams;
  const view = pick(search, "view", FEE_FILTERS);
  const list = await listFees(view, pageOf(search));
  const open = view !== "charged" && view !== "waived";
  return (
    <>
      <StaffHead title="Fees">The member always gets an email first. The charge follows {NOTICE_HOURS} hours later at the earliest, with the next daily job.</StaffHead>
      <Tabs path="/staff/fees" search={search} name="view" current={view} tabs={FEE_FILTERS.map((value) => ({ value, label: TABS[value] }))} />
      {list.rows.length ? (
        <>
          <Table cards label={TABS[view]} head={["Since", "Member", "For", { text: "Amount", className: "st-right" }, ...(view === "all" ? ["State"] : []), ...(open ? ["Decide"] : [])]}>
            {list.rows.map((fee) => (
              <tr key={fee.id}>
                <td className="st-num">{dayText(fee.createdAt)}</td>
                <td><Link className="st-link" href={`/staff/members/${fee.memberId}`} prefetch={false}>{fee.member}</Link></td>
                <td>{fee.reason}{fee.box ? <> <Link className="st-link" href={`/staff/boxes/${fee.box}`} prefetch={false}>Box {fee.box}</Link></> : null}</td>
                <td className="st-right st-num">{dollars(fee.amountCents)}</td>
                {view === "all" ? <td><FeeState status={fee.status} /></td> : null}
                {open ? <td><Decide fee={fee} /></td> : null}
              </tr>
            ))}
          </Table>
          <Pager path="/staff/fees" search={search} list={list} what={["fee", "fees"]} />
        </>
      ) : (
        <EmptyState title={EMPTY[view]} />
      )}
    </>
  );
}

function Decide({ fee }: { fee: FeeRow }) {
  if (fee.status === "charged" || fee.status === "waived") return null;
  return (
    <div className="st-stack st-decide">
      {fee.status === "pending" ? (
        <ActionForm action={approveFeeAction} values={{ feeId: fee.id }} button="Approve and email" look="primary" row>
          <TextField label="Amount" name="amount" inputMode="decimal" defaultValue={(fee.amountCents / 100).toFixed(2)} autoComplete="off" maxLength={10} required />
        </ActionForm>
      ) : null}
      {fee.status === "failed" ? <ActionForm action={retryFeeAction} values={{ feeId: fee.id }} button="Try again" /> : null}
      <details className="st-more">
        <summary>Waive this fee</summary>
        <ActionForm action={waiveFeeAction} values={{ feeId: fee.id }} button="Waive" row>
          <TextField label="Reason" name="reason" autoComplete="off" maxLength={300} required />
        </ActionForm>
      </details>
    </div>
  );
}
