"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent, type ReactNode } from "react";
import type { PayAnswer } from "@/app/subscribe/pay";
import { CardFields, type CardFieldsHandle } from "@/components/commerce/CardFields";
import { payWithBank } from "@/components/commerce/stripe-browser";
import { Button, catchFocus, Notice } from "@/components/ui";
import type { SavedCard } from "@/lib/payments/cards";
import type { PaymentsMode } from "@/lib/payments/mode";

const FAILED = { ok: false as const, error: "We got no answer. Check your connection and try again. You won't pay twice." };
const cardName = (brand: string) => (brand === "amex" ? "American Express" : brand.charAt(0).toUpperCase() + brand.slice(1));
const month = (card: SavedCard) => `${String(card.expMonth).padStart(2, "0")}/${String(card.expYear).slice(-2)}`;

type Props = {
  gateway: PaymentsMode;
  card: SavedCard | null;
  /** 0 is a free first month: then the card is only saved. */
  amountCents: number;
  /** Server action that takes the money and makes the change, with a card typed here or the saved one. Safe to send twice. */
  pay: (token: string | null) => Promise<PayAnswer>;
  label: string;
  busyLabel: string;
  doneHref: string;
  children?: ReactNode;
};

/** Card and payment behind one button. The card goes from this page straight to Stripe. */
export function PayForm({ gateway, card, amountCents, pay, label, busyLabel, doneHref, children }: Props) {
  const router = useRouter();
  const fields = useRef<CardFieldsHandle>(null);
  const running = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [another, setAnother] = useState(false);
  const [ready, setReady] = useState(false);
  const [refusedCard, setRefusedCard] = useState(false);
  const cards = gateway === "stripe";
  const typing = cards && (!card || another);

  async function run(): Promise<PayAnswer> {
    if (typing && amountCents > 0) {
      // One confirmation at the bank pays and keeps the card. What was typed stays, so a refused card can be corrected.
      const typed = await fields.current!.token();
      return typed.ok ? payWithBank(pay, typed.token) : typed;
    }
    if (typing) {
      const saved = await fields.current!.save();
      if (!saved.ok) return saved;
    }
    const answer = await payWithBank(pay);
    // The card is on the account now, so a second try doesn't save it again.
    if (typing && !answer.ok) { setAnother(false); router.refresh(); }
    if (!typing && !answer.ok && "reason" in answer && answer.reason === "declined") { setRefusedCard(true); setAnother(true); }
    return answer;
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setError(null);
    const answer = await run().catch(() => FAILED);
    if (answer.ok) return router.replace(doneHref); // The button stays busy until the next page is there.
    running.current = false;
    setBusy(false);
    setError(answer.error);
    catchFocus(".su-error"); // A refused card gives empty fields and a button that waits for them.
    if ("reload" in answer && answer.reload) router.refresh();
  }

  if (gateway === "off") {
    return <div className="su-form"><Notice tone="warn" title="Payments are not available right now">Nothing is charged and no plan starts. Try again later.</Notice></div>;
  }
  return (
    <form className="su-form" onSubmit={submit}>
      {!cards ? null : typing ? (
        <div className="su-card">
          <CardFields ref={fields} amountCents={amountCents} onReady={setReady} />
          {card && !refusedCard ? <Button look="quiet" size="sm" disabled={busy} onClick={() => { setAnother(false); catchFocus(".su-saved button"); }}>Use {cardName(card.brand)} ending in {card.last4}</Button> : null}
        </div>
      ) : (
        <div className="su-saved">
          <p><strong>{cardName(card!.brand)} ending in {card!.last4}</strong><span>Expires {month(card!)}</span></p>
          <Button look="quiet" size="sm" disabled={busy} onClick={() => { setAnother(true); setReady(false); catchFocus(".su-card button"); }}>Use another card</Button>
        </div>
      )}
      {error ? <div className="su-error" tabIndex={-1}><Notice tone="bad">{error}</Notice></div> : null}
      <div className="su-pay">
        <Button type="submit" look="primary" block busy={busy} disabled={typing && !ready}>{busy ? busyLabel : label}</Button>
        <noscript><p>Turn on JavaScript to pay. The card form needs it.</p></noscript>
        {children}
      </div>
    </form>
  );
}
