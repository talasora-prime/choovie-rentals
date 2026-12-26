import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm } from "@/components/staff/ActionForm";
import { BoxStatus, returnText } from "@/components/staff/labels";
import { Pager, SearchForm, StaffHead, Status, Table, Tabs } from "@/components/staff/parts";
import { TickAll } from "@/components/staff/TickAll";
import { ButtonLink } from "@/components/ui/Button";
import { TextField } from "@/components/ui/Field";
import { EmptyState } from "@/components/ui/Notice";
import { now, shopDay } from "@/lib/clock";
import { requireStaff } from "@/lib/staff/access";
import { BOX_VIEWS, countBoxes, listBoxes, type BoxListView, type BoxRow } from "@/lib/staff/boxes";
import { dayText, timeText } from "@/lib/staff/format";
import { one, pageOf, pick, type Search } from "@/lib/staff/paging";
import { manyDeliveredAction } from "../_actions/boxes";

export const metadata: Metadata = { title: "Orders" };

const VIEWS: Record<BoxListView, { tab: string; when: string; empty: string }> = {
  ready: { tab: "To pack", when: "Ready since", empty: "Every box is packed." },
  packed: { tab: "To ship", when: "Packed", empty: "No packed box waits for a label." },
  waiting: { tab: "Waiting for order 2", when: "Opened", empty: "No box waits for a second order." },
  out: { tab: "With members", when: "Shipped", empty: "No box is out." },
  overdue: { tab: "Overdue", when: "Delivered", empty: "Nobody is past the return date." },
  missing: { tab: "Discs missing", when: "Delivered", empty: "Every return is complete." },
  returning: { tab: "Coming back", when: "Scanned", empty: "No return is on its way." },
  closed: { tab: "Closed", when: "Closed", empty: "No box is closed yet." },
};
const WHEN = (row: BoxRow, view: BoxListView) =>
  ({ ready: row.readyAt, packed: row.packedAt, waiting: row.openedAt, out: row.shippedAt, overdue: row.deliveredAt, missing: row.deliveredAt, returning: row.returnScannedAt, closed: row.closedAt })[view];

/** The id of the form that the ticked boxes belong to. */
const DELIVERED = "delivered";

export default async function OrdersPage({ searchParams }: { searchParams: Promise<Search> }) {
  await requireStaff();
  const search = await searchParams;
  const view = pick(search, "view", BOX_VIEWS);
  const q = one(search, "q");
  const [list, counts] = await Promise.all([listBoxes(view, q, pageOf(search)), countBoxes()]);
  const { when, empty } = VIEWS[view];
  const packing = view === "ready" || view === "packed";
  const onTheWay = view === "out" ? list.rows.filter((row) => row.status === "shipped") : [];
  const first = list.rows.find((row) => !row.paused) ?? list.rows[0];
  return (
    <>
      <StaffHead
        title="Orders"
        action={packing && first && !q ? (
          <div className="st-row">
            {view === "ready" ? <ButtonLink href="/staff/orders/slips" prefetch={false}>Print packing slips</ButtonLink> : null}
            <ButtonLink look="primary" href={`/staff/boxes/${first.number}`}>{view === "ready" ? "Start packing" : "Start shipping"}</ButtonLink>
          </div>
        ) : null}
      >
        Every box from the first order to the last disc back.
      </StaffHead>
      <Tabs path="/staff/orders" search={{ q }} name="view" current={view} tabs={BOX_VIEWS.map((value) => ({ value, label: VIEWS[value].tab, count: counts[value] }))} />
      <SearchForm path="/staff/orders" search={search} label="Box number, name or email" keep={["view"]} />
      {list.rows.length ? (
        <>
          {onTheWay.length ? (
            <section className="st-panel mb-4" aria-label="Mark boxes as delivered">
              <ActionForm id={DELIVERED} action={manyDeliveredAction} button="Mark ticked boxes as delivered" row>
                <TextField label="Delivered on" hint="Tick the boxes USPS delivered on this day. Their return date counts from it." name="day" type="date" defaultValue={shopDay(now())} max={shopDay(now())} required />
                <TickAll form={DELIVERED} name="box" />
              </ActionForm>
            </section>
          ) : null}
          <Table label={VIEWS[view].tab} head={[...(onTheWay.length ? [{ text: "Arrived", className: "st-tick" }] : []), "Box", "Member", { text: "Discs", className: "st-right" }, { text: when, className: "st-wide" }, "State"]}>
            {list.rows.map((row) => (
              <tr key={row.id}>
                {onTheWay.length ? <td className="st-tick">{row.status === "shipped" ? <label><input type="checkbox" form={DELIVERED} name="box" value={row.id} /><span className="sr-only">Box {row.number} has arrived</span></label> : null}</td> : null}
                <td><Link className="st-link st-num" href={`/staff/boxes/${row.number}`} prefetch={false}>{row.number}</Link></td>
                <td>{row.member}</td>
                <td className="st-right st-num">{packing ? `${row.packed} of ${row.discs}` : row.settled && view !== "closed" ? `${row.discs - row.settled} of ${row.discs} out` : row.discs}</td>
                <td className="st-num st-wide">{view === "ready" || view === "packed" ? timeText(WHEN(row, view) ?? row.openedAt) : dayText(WHEN(row, view) ?? row.openedAt)}</td>
                <td><Note row={row} view={view} /></td>
              </tr>
            ))}
          </Table>
          <Pager path="/staff/orders" search={search} list={list} what={["box", "boxes"]} />
        </>
      ) : (
        <EmptyState title={q ? `No box for "${q}" here` : empty}>{q ? "Look in the other tabs, or search for less." : null}</EmptyState>
      )}
    </>
  );
}

function Note({ row, view }: { row: BoxRow; view: BoxListView }) {
  if (view === "waiting") return row.singleRequestedAt ? <Status tone="warn">Wants order 1 shipped alone</Status> : <span className="st-dim">{row.orders} of 2 orders</span>;
  if (view === "ready" || view === "packed") {
    return (
      <span className="st-row">
        {row.paused ? <Status tone="bad">Shipping paused</Status> : null}
        {row.service === "priority" ? <Status tone="warn">Priority Mail</Status> : null}
        {row.shipSingle ? <span className="st-dim">One order alone</span> : null}
      </span>
    );
  }
  if (view === "missing") return <Status tone={row.returns.pausesShipping ? "bad" : "warn"}>{row.returns.daysOut === null ? "No delivery day" : `Day ${row.returns.daysOut}`}</Status>;
  // An overdue box already says its day.
  const returns = row.returns.pausesShipping && row.returns.dueDay ? `due ${dayText(row.returns.dueDay)}` : returnText(row.returns);
  return <><BoxStatus status={row.status} returns={row.returns} />{view === "out" || view === "overdue" ? <span className="st-dim st-wide"> {returns}</span> : null}</>;
}
