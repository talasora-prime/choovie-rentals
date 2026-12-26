import type { Metadata } from "next";
import Link from "next/link";
import { MissingDiscs } from "@/components/staff/MissingDiscs";
import { StaffHead, Table } from "@/components/staff/parts";
import { EmptyState, Notice } from "@/components/ui/Notice";
import { requireStaff } from "@/lib/staff/access";
import { boxesFor, boxesWithMissingDiscs, failedRenewals, ordersWithoutPlan, readToday, type ShortBox } from "@/lib/staff/boxes";
import { dayText, timeText } from "@/lib/staff/format";
import { now } from "@/lib/clock";
import { PURCHASE_DAY } from "@/lib/rentals/rules";

export const metadata: Metadata = { title: "Today" };

type Task = { n: number; what: string; why: string; href: string };

export default async function TodayPage() {
  await requireStaff();
  const [today, newLabels, lost, missing, stuck, renewals] = await Promise.all([readToday(), boxesFor("newLabels"), boxesFor("lostReturns"), boxesWithMissingDiscs(), ordersWithoutPlan(), failedRenewals()]);
  const tasks: Task[] = [
    { n: today.ready, what: "Boxes to pack", why: "Priority Mail first, then the longest wait", href: "/staff/orders" },
    { n: today.packed, what: "Boxes to ship", why: "Packed, waiting for a USPS label", href: "/staff/orders?view=packed" },
    { n: today.singleRequests, what: "Members who want one order shipped alone", why: "They don't want to wait for order 2", href: "/staff/orders?view=waiting" },
    { n: today.arriving, what: "Boxes that may have arrived", why: "Check them at USPS and tick them in the list. The return date counts from that day", href: "/staff/orders?view=out" },
    { n: today.returning, what: "Boxes on their way back", why: "Check the discs in when they arrive", href: "/staff/check-in" },
    { n: today.pendingFees, what: "Fees to decide", why: "Nothing is charged until you approve it", href: "/staff/fees" },
    { n: today.failedFees, what: "Fees that could not be charged", why: "Try again, or waive them", href: "/staff/fees?view=failed" },
    { n: today.failedEmails, what: "Emails that could not be sent", why: "The member has not heard from us", href: "/staff/emails?view=failed" },
  ].filter((task) => task.n > 0);
  const quiet: [string, number, string][] = [
    ["Waiting for order 2", today.waiting, "/staff/orders?view=waiting"], ["With members", today.out, "/staff/orders?view=out"], ["Past the return date", today.overdue, "/staff/orders?view=overdue"],
  ];
  return (
    <>
      <StaffHead title="Today">{dayText(now())}, Milwaukee time</StaffHead>
      {today.job.late ? (
        <Notice tone="warn" title="The daily job is late" action={<Link className="st-link" href="/staff/jobs">Open jobs</Link>}>
          {today.job.last ? `It last finished on ${timeText(today.job.last)}.` : "It has not run yet."} Reminders, renewals and fees wait for it.
        </Notice>
      ) : null}
      {tasks.length ? (
        <ul className="st-tasks">
          {tasks.map(({ n, what, why, href }) => (
            <li key={what}><Link href={href} prefetch={false}><b>{n}</b><span><strong>{what}</strong><small>{why}</small></span><span aria-hidden="true">Open</span></Link></li>
          ))}
        </ul>
      ) : (
        <EmptyState title="Nothing to do right now">New boxes show up here as soon as both orders are in.</EmptyState>
      )}
      <Boxes title="Send a new return label" boxes={newLabels}>No USPS scan by day 28. Make a label, email it to the member and note its number on the box page.</Boxes>
      <Boxes title="Scanned, but never arrived" boxes={lost}>USPS scanned these returns, but the discs are not here 60 days after delivery. Look for them, then decide on the box page.</Boxes>
      {missing.length ? (
        <>
          <h2 className="st-h2">Discs missing from a return</h2>
          <p className="st-dim">The box is here, these discs are not. Look on the shelf and in the packaging first. The member is reminded by email, and from day {PURCHASE_DAY} each disc is a fee for you to decide.</p>
          <MissingDiscs rows={missing} />
          {today.missing > missing.length ? <p><Link className="st-link" href="/staff/orders?view=missing" prefetch={false}>All {today.missing} boxes</Link></p> : null}
        </>
      ) : null}
      {stuck.length ? (
        <>
          <h2 className="st-h2">Order 1 waits, but order 2 cannot come</h2>
          <p className="st-dim">The plan is paused or has ended. Ask the member, then ship order 1 alone or cancel it on the box page.</p>
          <Table label="Orders without a running plan" head={["Box", "Member", "Plan", "Since"]}>
            {stuck.map((box) => (
              <tr key={box.id}>
                <td><Link className="st-link st-num" href={`/staff/boxes/${box.number}`}>{box.number}</Link></td>
                <td><Link className="st-link" href={`/staff/members/${box.memberId}`} prefetch={false}>{box.member}</Link></td>
                <td>{box.plan === "paused" ? "Paused" : "Ended"}</td>
                <td>{dayText(box.openedAt)}</td>
              </tr>
            ))}
          </Table>
        </>
      ) : null}
      {renewals.length ? (
        <>
          <h2 className="st-h2">Plans that could not be renewed</h2>
          <Table label="Failed renewals" head={["Member", "Tries", "Next"]}>
            {renewals.map((row) => (
              <tr key={row.memberId}>
                <td><Link className="st-link" href={`/staff/members/${row.memberId}`}>{row.member}</Link></td>
                <td className="st-num">{row.tries}</td>
                <td>{row.givenUp ? "No more tries. The member can pay in My Account." : "Tried again tomorrow"}</td>
              </tr>
            ))}
          </Table>
        </>
      ) : null}
      <h2 className="st-h2">Boxes out</h2>
      <ul className="st-row items-baseline">
        {quiet.map(([what, n, href]) => <li key={what}><Link className="st-link" href={href} prefetch={false}>{what}: {n}</Link></li>)}
        {today.openIssues ? <li className="st-dim">Free replacements still to send: {today.openIssues}. They are packed with the member&apos;s next box.</li> : null}
      </ul>
    </>
  );
}

function Boxes({ title, boxes, children }: { title: string; boxes: ShortBox[]; children: string }) {
  if (boxes.length === 0) return null;
  return (
    <>
      <h2 className="st-h2">{title}</h2>
      <p className="st-dim">{children}</p>
      <Table label={title} head={["Box", "Member", "Delivered"]}>
        {boxes.map((box) => (
          <tr key={box.id}>
            <td><Link className="st-link st-num" href={`/staff/boxes/${box.number}`}>{box.number}</Link></td>
            <td>{box.member}</td>
            <td>{box.deliveredAt ? dayText(box.deliveredAt) : ""}</td>
          </tr>
        ))}
      </Table>
    </>
  );
}
