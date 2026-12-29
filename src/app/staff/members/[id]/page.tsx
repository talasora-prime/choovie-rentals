import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { ActionForm } from "@/components/staff/ActionForm";
import { BOX_STATE, emailName, EMAIL_STATE, FEE_STATE, PAYMENT_STATE, PLAN_STATE } from "@/components/staff/logs/words";
import { Facts, StaffHead, Status, Table } from "@/components/staff/parts";
import "@/components/staff/titles/titles.css";
import { TextField } from "@/components/ui/Field";
import { FormatMark } from "@/components/ui/FormatMark";
import { Notice } from "@/components/ui/Notice";
import { now } from "@/lib/clock";
import { dollars } from "@/lib/plans";
import { readQueue } from "@/lib/queue/queue";
import type { BoxStatus } from "@/lib/rentals/types";
import { requireStaff } from "@/lib/staff/access";
import { dayText } from "@/lib/staff/format";
import { memberNotes } from "@/lib/staff/members";
import { NOTE_LIMIT, readPaymentNotes } from "@/lib/staff/payment-notes";
import { refundable } from "@/lib/staff/refunds";
import { readMember } from "@/lib/staff/people";
import { paymentNoteAction, refundAction } from "../../_actions/office";

export const metadata: Metadata = { title: "Member" };

const DISC_STATE = { ready: "On the shelf", out: "All copies out", soon: "Not released yet", gone: "Hidden from the shop" } as const;

function Part({ title, empty, children }: { title: string; empty: string | null; children: ReactNode }) {
  return <section><h2 className="st-h2">{title}</h2>{empty ? <p className="st-dim">{empty}</p> : children}</section>;
}

export default async function MemberPage({ params }: { params: Promise<{ id: string }> }) {
  await requireStaff();
  const member = await readMember((await params).id);
  if (!member) notFound();
  const [queue, paid] = await Promise.all([readQueue(member.id), readPaymentNotes(member.payments.map((payment) => payment.id))]);
  const { subscription, live, ordersUsed, next } = member.rentals;
  const notes = memberNotes(member);
  const plan = subscription ? PLAN_STATE[subscription.status] : null;
  return (
    <>
      <StaffHead title={member.name} trail={[{ href: "/staff/members", label: "Members" }]}>{member.email}{member.emailConfirmedAt ? " (confirmed)" : " (not confirmed yet)"}{member.role === "member" ? "" : `, ${member.role}`}</StaffHead>
      {notes.length ? (
        <section className="cat-notes" aria-label="Needs attention">
          {notes.map((note) => (
            <Notice key={`${note.title}${note.href}`} tone={note.tone === "bad" ? "bad" : "warn"} title={note.title} action={note.href ? <Link className="st-link" href={note.href}>{note.link}</Link> : undefined}>{note.text}</Notice>
          ))}
        </section>
      ) : null}
      <div className="st-split">
        <div>
          <Part title="Boxes" empty={member.boxes.length ? null : "No boxes yet."}>
            <Table label="Boxes" head={["Box", "State", { text: "Discs", className: "st-wide" }, "Return by"]}>
              {member.boxes.map((box) => {
                const current = live.find((one) => one.number === box.number);
                return (
                  <tr key={box.number} className="cat-row">
                    <td><Link className="st-link" href={`/staff/boxes/${box.number}`} prefetch={false}>{box.number}</Link></td>
                    <td><Status tone={current?.returns.pausesShipping ? "bad" : current ? "good" : "plain"}>{current?.returns.partlyBack ? "Discs missing" : BOX_STATE[box.status as BoxStatus]}</Status></td>
                    <td className="st-wide st-num">{current ? current.orders.reduce((sum, order) => sum + order.discs.length, 0) : <span className="st-dim">Opened {dayText(box.openedAt)}</span>}</td>
                    <td>{current?.returns.dueDay && (current.status === "delivered" || current.returns.partlyBack) ? dayText(current.returns.dueDay) : <span className="st-dim">{box.closedAt ? `Closed ${dayText(box.closedAt)}` : "None yet"}</span>}</td>
                  </tr>
                );
              })}
            </Table>
          </Part>
          <Part title={`Movie Queue${queue.length ? ` (${queue.length})` : ""}`} empty={queue.length ? null : "The queue is empty."}>
            <Table label="Movie Queue" head={["Place", "Disc", "Stock"]}>
              {queue.slice(0, 20).map((disc, index) => (
                <tr key={disc.discId}>
                  <td className="st-num">{index + 1}</td>
                  <td><FormatMark format={disc.format} /> <Link className="st-link" href={`/staff/titles/${disc.slug}`} prefetch={false}>{disc.name}{disc.discLabel ? `, ${disc.discLabel}` : ""}</Link></td>
                  <td><Status tone={disc.state === "ready" ? "good" : "warn"}>{DISC_STATE[disc.state]}</Status></td>
                </tr>
              ))}
            </Table>
            {queue.length > 20 ? <p className="st-dim">And {queue.length - 20} more after these.</p> : null}
          </Part>
          <Part title="Fees" empty={member.fees.length ? null : "No fees."}>
            <Table label="Fees" head={["For", "Amount", "State", { text: "Day", className: "st-wide" }]}>
              {member.fees.map((fee) => (
                <tr key={fee.id}><td>{fee.reason}</td><td className="st-num">{dollars(fee.amountCents)}</td><td><Status tone={FEE_STATE[fee.status].tone}>{FEE_STATE[fee.status].label}</Status></td><td className="st-wide st-dim">{dayText(fee.createdAt)}</td></tr>
              ))}
            </Table>
          </Part>
          <Part title="Payments" empty={member.payments.length ? null : "No payments."}>
            <p className="st-dim">A refund sends money back to the card. The plan, orders and fees stay as they are, so change those too if you need to.</p>
            <Table label="Payments" head={["For", "Amount", "State", { text: "Day", className: "st-wide" }]}>
              {member.payments.map((payment) => {
                const state = PAYMENT_STATE[payment.status] ?? { label: payment.status, tone: "plain" as const };
                return (
                  <tr key={payment.id}>
                    <td>{payment.description}{payment.gateway === "preview" ? <span className="st-dim"> (preview, no money moved)</span> : null}
                      {paid.get(payment.id)?.map((entry) => <p key={entry.id}>{entry.note} <span className="st-dim">{entry.who ?? "Someone who left"}, {dayText(entry.at)}</span></p>)}
                      {refundable(payment) > 0 ? (
                        <details className="st-more">
                          <summary>Refund</summary>
                          <ActionForm key={payment.refundedCents} action={refundAction} values={{ paymentId: payment.id, seen: String(payment.refundedCents) }} button="Send the money back" confirm="Send this money back to the member's card? It can't be undone, and the member gets an email.">
                            <TextField label="Amount" hint={`Up to ${dollars(refundable(payment))}.`} name="amount" inputMode="decimal" defaultValue={dollars(refundable(payment))} autoComplete="off" required />
                            <TextField label="Why?" name="reason" autoComplete="off" maxLength={NOTE_LIMIT} required />
                          </ActionForm>
                        </details>
                      ) : null}
                      {payment.status === "started" ? null : (
                        <details className="st-more">
                          <summary>Add a note</summary>
                          <ActionForm action={paymentNoteAction} values={{ paymentId: payment.id }} button="Save note">
                            <TextField label="What was done?" name="note" autoComplete="off" maxLength={NOTE_LIMIT} required />
                          </ActionForm>
                        </details>
                      )}
                    </td>
                    <td className="st-num">{dollars(payment.amountCents)}</td><td><Status tone={state.tone}>{state.label}</Status>{payment.status === "succeeded" && payment.refundedCents > 0 ? <p className="st-dim">{dollars(payment.refundedCents)} went back</p> : null}</td><td className="st-wide st-dim">{dayText(payment.createdAt)}</td>
                  </tr>
                );
              })}
            </Table>
          </Part>
          <Part title="Emails" empty={member.emails.length ? null : "No emails."}>
            <Table label="Emails" head={["Email", "State", "Day"]}>
              {member.emails.map((email) => (
                <tr key={email.id} className="cat-row">
                  <td><Link className="st-link" href={`/staff/emails/${email.id}`} prefetch={false}>{emailName(email.kind)}</Link></td>
                  <td><Status tone={EMAIL_STATE[email.status]?.tone}>{EMAIL_STATE[email.status]?.label ?? email.status}</Status></td><td className="st-dim">{dayText(email.createdAt)}</td>
                </tr>
              ))}
            </Table>
          </Part>
        </div>
        <aside className="st-panel" aria-label="Plan">
          <h2 className="st-h2">Plan</h2>
          <Facts
            rows={[
              ["Plan", subscription?.plan.name ?? "No plan"], ["State", plan ? <Status key="state" tone={plan.tone}>{plan.label}</Status> : null],
              ["Paid until", subscription?.periodEnd ? dayText(subscription.periodEnd) : null],
              ["Orders", subscription ? `${ordersUsed} of ${subscription.plan.ordersPerMonth} this month` : null],
              ["Boxes now", subscription ? `${live.length} of ${member.rentals.boxesAllowed}` : live.length || null],
              ["Next order", subscription ? (next.ok ? (next.joinBoxId ? "Joins the open box" : "Opens a new box") : { no_plan: "Needs a plan", plan_paused: "Waits: the plan is paused", month_used: "Waits for the new month", boxes_out: "Waits for returned discs" }[next.code]) : null],
              ["Username", member.username], ["Member since", dayText(member.createdAt)],
            ]}
          />
        </aside>
      </div>
    </>
  );
}
