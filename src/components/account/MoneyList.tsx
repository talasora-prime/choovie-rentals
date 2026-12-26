import { dollars } from "@/lib/plans";
import type { FeeKind, FeeStatus } from "@/lib/rentals/types";
import { tableDay } from "./format";

export type PaymentRow = { id: string; description: string; amountCents: number; status: "started" | "succeeded" | "failed" | "refunded"; createdAt: Date };
export type FeeRow = { id: string; kind: FeeKind; reason: string; amountCents: number; status: FeeStatus; createdAt: Date; chargedAt: Date | null };

const PAYMENT: Record<PaymentRow["status"], string> = { started: "In progress", succeeded: "Paid", failed: "Declined", refunded: "Refunded" };
const FEE: Record<FeeStatus, string> = { pending: "Not charged yet", notified: "We emailed you. Not charged yet", charged: "Charged", waived: "Dropped, nothing to pay", failed: "Card declined" };

type Row = { id: string; day: Date; what: string; amountCents: number; status: string; bad: boolean };

/** Every payment, newest first. Each row reads as a sentence on a phone and as a table on a wide screen. */
export function PaymentList({ payments }: { payments: PaymentRow[] }) {
  if (payments.length === 0) return <p className="acc-muted">No payments yet.</p>;
  return <MoneyTable caption="Payments" rows={payments.map((row) => ({ id: row.id, day: row.createdAt, what: row.description, amountCents: row.amountCents, status: PAYMENT[row.status], bad: row.status === "failed" }))} />;
}

/** Fees with their reason. We always email before any charge, and the page says so. */
export function FeeList({ fees }: { fees: FeeRow[] }) {
  if (fees.length === 0) return null;
  return (
    <section className="acc-section">
      <h2 className="ui-h3">Fees</h2>
      <p className="acc-muted">We email you before any charge.</p>
      <MoneyTable caption="Fees" rows={fees.map((fee) => ({ id: fee.id, day: fee.chargedAt ?? fee.createdAt, what: fee.reason, amountCents: fee.amountCents, status: FEE[fee.status], bad: fee.status === "failed" }))} />
    </section>
  );
}

function MoneyTable({ caption, rows }: { caption: string; rows: Row[] }) {
  return (
    <table className="acc-money">
      <caption className="sr-only">{caption}</caption>
      <thead><tr><th scope="col">Date</th><th scope="col">For</th><th scope="col">Status</th><th scope="col">Amount</th></tr></thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.id}>
            <td>{tableDay(row.day)}</td>
            <th scope="row">{row.what}</th>
            <td data-tone={row.bad ? "bad" : undefined}>{row.status}</td>
            <td>{dollars(row.amountCents)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
