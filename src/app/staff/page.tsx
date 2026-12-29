import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { AlertIcon, CardIcon, ChevronIcon, FeeIcon, LabelIcon, MailFailedIcon, type StaffIcon } from "@/components/staff/icons";
import { BOX_ICON } from "@/components/staff/labels";
import { OrdersChart } from "@/components/staff/OrdersChart";
import { StaffHead, Status } from "@/components/staff/parts";
import { EmptyState } from "@/components/ui/Notice";
import { now } from "@/lib/clock";
import { requireStaff } from "@/lib/staff/access";
import { boxesFor, failedRenewals, firstBox, ordersWithoutPlan, readToday, type Today } from "@/lib/staff/boxes";
import { readFacts, RENEWAL_DAYS } from "@/lib/staff/facts";
import { dayText, shortTime } from "@/lib/staff/format";
import { latestLog, type LogRow } from "@/lib/staff/log";
import { logSentence } from "@/lib/staff/log-words";
import { readServerState } from "@/lib/staff/server-check";
import { tasksFor, type Task, type TaskSign } from "@/lib/staff/tasks";

export const metadata: Metadata = { title: "Today" };

const SIGNS: Record<TaskSign, StaffIcon> = {
  job: AlertIcon, email: MailFailedIcon, card: CardIcon, label: LabelIcon, fee: FeeIcon,
  ready: BOX_ICON.ready, packed: BOX_ICON.packed, waiting: BOX_ICON.open, returning: BOX_ICON.returning, arriving: BOX_ICON.delivered, missing: BOX_ICON.missing,
};
/** So many boxes or members are named in one line. */
const NAMED = 4;

export default async function TodayPage() {
  await requireStaff();
  const at = now();
  const [today, ready, packed, newLabels, lost, stuck, renewals, facts, latest, server] = await Promise.all([
    readToday(at), firstBox("ready", at), firstBox("packed", at), boxesFor("newLabels", at), boxesFor("lostReturns", at), ordersWithoutPlan(), failedRenewals(at), readFacts(at), latestLog(8), readServerState(at),
  ]);
  const tasks = tasksFor({ today, first: { ready, packed }, newLabels, lost, stuck, renewals, server });
  const { orders, members, discs } = facts;
  const placed = (days: number) => orders.slice(-days).reduce((sum, { n }) => sum + n, 0);
  return (
    <>
      <StaffHead title="Today">{dayText(at)}, Milwaukee time</StaffHead>
      {tasks.length ? (
        <>
          <h2 className="sr-only">Needs you now</h2>
          <ul className="st-tasks">{tasks.map((task) => <TaskLine key={task.key} task={task} first={task === tasks.find(({ go }) => go)} />)}</ul>
        </>
      ) : (
        <EmptyState title="Nothing to do right now">New boxes show up here as soon as both orders are in.</EmptyState>
      )}

      <h2 className="st-h2">Where the boxes are</h2>
      <Flow today={today} />

      <div className="st-facts-grid">
        <Part title="Orders" className="st-span">
          <Numbers rows={[["Last 7 days", placed(7)], ["Last 30 days", placed(30)]]} wide />
          <OrdersChart days={orders} />
        </Part>
        <Part title="Members with a plan" more={["All members", "/staff/members?show=active"]}>
          <Numbers
            rows={[
              ...members.plans.map(({ name, members: n }): [string, number] => [name, n]), ["All plans", members.total, "total"],
              ["Paused now", members.paused], ["End after this month", members.ending], [`Renew in the next ${RENEWAL_DAYS} days`, members.renewing],
            ]}
          />
          {members.preview ? <p className="st-note">{members.preview === members.total ? "All of them are" : `${members.preview} of them ${members.preview === 1 ? "is" : "are"}`} preview plans, without a card.</p> : null}
        </Part>
        <Part title="Latest activity" className="st-span" more={["All activity", "/staff/log"]}>
          {latest.length ? <ol className="st-latest">{latest.map((row) => <Latest key={row.id} row={row} at={at} />)}</ol> : <p className="st-dim">Every change staff and jobs make appears here.</p>}
        </Part>
        <Part title="Discs" more={["Titles that run low", "/staff/titles?show=low"]}>
          <Numbers
            rows={[
              ["On the shelf", discs.shelf], ["Kept for orders here", discs.reserved], ["With members", discs.out], ["Damaged or lost", discs.broken],
              ["Titles with 1 copy or none left", discs.low], ...(today.openIssues ? [["Free replacements to send", today.openIssues] as [string, number]] : []),
            ]}
          />
          {discs.preview ? <p className="st-note">{discs.preview.toLocaleString("en-US")} of these copies are preview data, not real stock yet.</p> : null}
        </Part>
      </div>
    </>
  );
}

function TaskLine({ task: { sign, tone, title, why, go, about = [] }, first }: { task: Task; first: boolean }) {
  const Sign = SIGNS[sign];
  return (
    <li data-tone={tone}>
      <Sign size={24} />
      <div>
        <strong>{title}</strong>
        <p>{why}</p>
        {about.length > 1 ? (
          <ul>
            {about.slice(0, go ? NAMED : undefined).map((one) => <li key={one.href}><Link href={one.href} prefetch={false}>{one.label}</Link></li>)}
            {go && about.length > NAMED ? <li>and {about.length - NAMED} more</li> : null}
          </ul>
        ) : null}
      </div>
      {go ? <Link href={go.href} prefetch={false} className={`ui-btn ui-btn-sm ${first ? "ui-btn-primary" : "ui-btn-secondary"}`}><span>{go.label}</span><span className="sr-only">: {title}</span><ChevronIcon size={22} /></Link> : null}
    </li>
  );
}

function Flow({ today }: { today: Today }) {
  const steps: { icon: StaffIcon; n: number; name: string; view: string; note?: ReactNode }[] = [
    { icon: BOX_ICON.open, n: today.waiting, name: "Waiting for order 2", view: "waiting" },
    { icon: BOX_ICON.ready, n: today.ready, name: "To pack", view: "ready", note: today.priority ? `${today.priority} Priority Mail` : null },
    { icon: BOX_ICON.packed, n: today.packed, name: "To ship", view: "packed" },
    { icon: BOX_ICON.delivered, n: today.out, name: "With members", view: "out", note: today.overdue ? <Status tone="bad">{today.overdue} overdue</Status> : null },
    { icon: BOX_ICON.returning, n: today.returning, name: "Coming back", view: "returning" },
    { icon: BOX_ICON.missing, n: today.missing, name: "Missing discs", view: "missing" },
  ];
  return (
    <ul className="st-flow">
      {steps.map(({ icon: Icon, n, name, view, note }) => (
        <li key={view}><Link href={`/staff/orders?view=${view}`} prefetch={false} data-none={n === 0 ? "" : undefined}><span><Icon size={22} /><b>{n}</b></span> {name}{note ? <small> {note}</small> : null}</Link></li>
      ))}
    </ul>
  );
}

function Part({ title, more, className, children }: { title: string; more?: [label: string, href: string]; className?: string; children: ReactNode }) {
  return (
    <section className={className}>
      <h2 className="st-h2">{title}</h2>
      {children}
      {more ? <p><Link className="st-link" href={more[1]} prefetch={false}>{more[0]}</Link></p> : null}
    </section>
  );
}

const Numbers = ({ rows, wide = false }: { rows: [name: string, n: number, look?: "total"][]; wide?: boolean }) => (
  <dl className={wide ? "st-numbers st-numbers-wide" : "st-numbers"}>{rows.map(([name, n, look]) => <div key={name} data-look={look}><dt>{name}</dt><dd>{n.toLocaleString("en-US")}</dd></div>)}</dl>
);

const Latest = ({ row, at }: { row: LogRow; at: Date }) => (
  <li>
    <div>
      {logSentence(row.action, row.data)}
      {row.link ? <> <Link href={row.link.href} prefetch={false}>{row.link.label}<ChevronIcon size={14} /></Link></> : row.box ? ` Box ${row.box}` : null}
    </div>
    <small>{row.who ?? "Scheduled job"}, {shortTime(row.at, at)}</small>
  </li>
);
