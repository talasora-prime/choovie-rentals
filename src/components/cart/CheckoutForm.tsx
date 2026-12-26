"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { CardFields, type CardFieldsHandle } from "@/components/commerce/CardFields";
import { payWithBank } from "@/components/commerce/stripe-browser";
import { BoxMeter, Button, ButtonLink, catchFocus, Choice, FormatMark, Notice, Poster, TextArea } from "@/components/ui";
import type { AddressRecord } from "@/lib/account/addresses";
import { plural } from "@/components/account/format";
import type { OrderSize } from "@/lib/cart/service";
import type { CheckoutErrors, CheckoutInput, CheckoutResult } from "@/lib/checkout/service";
import { NOTES_LIMIT, SHIPPING, type ShippingService } from "@/lib/checkout/types";
import { dollars } from "@/lib/plans";
import { discName, type DiscView } from "@/lib/queue/disc-view";
import { AddressFields, addressFrom } from "./AddressFields";
import "./cart.css";
import "./checkout.css";

type Props = {
  /** The same key never places a second order, so it stays the same while this page is open. */
  orderKey: string;
  cart: DiscView[];
  order: OrderSize;
  priorityCents: number;
  name: string;
  email: string;
  shipping: AddressRecord | null;
  billing: AddressRecord | null;
  /** Null while no card processor is connected. */
  payment: { card: { brand: string; last4: string } | null } | null;
  /** Nobody can pay right now, so only what is included can be chosen. */
  paymentsOff?: boolean;
  place: (input: CheckoutInput) => Promise<CheckoutResult>;
};

type Problem = { text: string; code?: string };
const NO_ANSWER: CheckoutResult = { ok: false, error: "We got no answer. Check your connection and press the button again. You won't get two orders." };

export function CheckoutForm({ orderKey, cart, order, priorityCents, name, email, shipping, billing, payment, paymentsOff = false, place }: Props) {
  const router = useRouter();
  const form = useRef<HTMLFormElement>(null);
  const card = useRef<CardFieldsHandle>(null);
  const [key] = useState(orderKey);
  const [service, setService] = useState<ShippingService>("ground");
  const [sameBilling, setSameBilling] = useState(!billing || !shipping || sameAddress(billing, shipping));
  const [newCard, setNewCard] = useState(payment !== null && payment.card === null);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<CheckoutErrors>({});
  const [problem, setProblem] = useState<Problem | null>(null);
  const cents = service === "priority" ? priorityCents : 0;
  const noPriority = paymentsOff && priorityCents > 0;
  const needsCard = cents > 0 && payment !== null;

  // After a refused order the first wrong field gets the cursor. When no field is wrong, the message does.
  useEffect(() => {
    if (problem) form.current?.querySelector<HTMLElement>(Object.keys(errors).length > 0 ? '[aria-invalid="true"]' : ".ck-problem")?.focus();
  }, [errors, problem]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const typed = new FormData(event.currentTarget);
    setBusy(true);
    setProblem(null);
    setErrors({});
    const refuse = (next: Problem, fields: CheckoutErrors = {}) => {
      setProblem(next);
      setErrors(fields);
      setBusy(false);
    };
    let token: string | null = null;
    if (needsCard && newCard) {
      const typed = await card.current?.token();
      if (!typed?.ok) return refuse({ text: typed?.error ?? "The card form is still loading. Try again in a moment.", code: "card" });
      token = typed.token;
    }
    const input: CheckoutInput = {
      key,
      discIds: cart.map((disc) => disc.discId),
      service,
      shownCents: cents,
      shipping: addressFrom(typed, "shipping"),
      billing: sameBilling ? null : addressFrom(typed, "billing"),
      notes: String(typed.get("notes") ?? ""),
      termsAccepted: typed.get("terms") === "on",
    };
    const answer: CheckoutResult = await payWithBank((cardToken) => place({ ...input, cardToken }).catch(() => NO_ANSWER), token);
    if (answer.ok) return router.replace(`/checkout/placed/${answer.orderId}`);
    if (answer.code === "no_card") setNewCard(true);
    refuse({ text: answer.error, code: answer.code }, answer.errors);
  }

  const cartProblem = problem?.code === "out_of_stock" || problem?.code === "not_available" || problem?.code === "cart_changed" || problem?.code === "order_not_full";
  const cardProblem = payment !== null && (problem?.code === "declined" || problem?.code === "confirm" || problem?.code === "card");
  return (
    <>
      <div className="od-title"><h1 className="ui-h1">Checkout</h1><p>Order {order.slot}, {plural(cart.length, "disc")}</p></div>
      <form ref={form} className="ck" noValidate onSubmit={(event) => void submit(event)}>
        <div className="ck-main">
          <fieldset disabled={busy}>
            <legend className="ui-h2">Delivery address</legend>
            <AddressFields kind="shipping" address={shipping} name={name} errors={errors.shipping} />
            <Choice label="My billing address is the same" checked={sameBilling} onChange={(event) => setSameBilling(event.target.checked)} />
          </fieldset>
          {sameBilling ? null : (
            <fieldset disabled={busy}>
              <legend className="ui-h2">Billing address</legend>
              <AddressFields kind="billing" address={billing} name={name} errors={errors.billing} />
            </fieldset>
          )}
          <fieldset disabled={busy}>
            <legend className="ui-h2">Shipping</legend>
            <div className="ck-choices">
              {(["ground", "priority"] as const).map((one) => (
                <Choice
                  key={one}
                  type="radio"
                  name="service"
                  value={one}
                  checked={service === one}
                  disabled={one === "priority" && noPriority}
                  onChange={() => setService(one)}
                  label={<><strong>{SHIPPING[one].name}</strong><br />{SHIPPING[one].days}</>}
                  note={one === "ground" ? "Free" : noPriority ? "Not available right now" : priorityCents > 0 ? dollars(priorityCents) : "Paid for this box"}
                />
              ))}
            </div>
          </fieldset>
          {needsCard ? (
            <fieldset disabled={busy}>
              <legend className="ui-h2">Card for Priority Mail</legend>
              {newCard ? <CardFields ref={card} amountCents={cents} /> : <p>We charge {dollars(cents)} to {payment.card ? `your ${brand(payment.card.brand)} ending in ${payment.card.last4}` : "your card"}.</p>}
              {newCard && !payment.card ? null : <Button look="quiet" size="sm" onClick={() => setNewCard(!newCard)}>{newCard ? "Use my saved card" : "Use another card"}</Button>}
            </fieldset>
          ) : null}
          <fieldset disabled={busy}>
            <legend className="sr-only">Notes</legend>
            <TextArea label="Note for this order (optional)" name="notes" rows={3} maxLength={NOTES_LIMIT} error={errors.notes} />
          </fieldset>
        </div>

        <aside className="ck-side" aria-label="Your order">
          <div className="ck-discs-head"><h2 className="ui-h3">Order {order.slot}</h2><Link prefetch={false} href="/cart">Change discs</Link></div>
          <BoxMeter label={`Order ${order.slot}`} orders={[{ title: `Order ${order.slot}`, size: order.size, note: `${cart.length} of ${order.size} discs`, discs: cart.map((disc) => ({ ...disc, key: disc.discId })) }]} />
          <ul className="ck-discs">
            {cart.map((disc) => (
              <li key={disc.discId}><Poster posterKey={disc.posterKey} color={disc.posterColor} alt="" sizes="40px" /><span>{discName(disc)}</span><FormatMark format={disc.format} /></li>
            ))}
          </ul>
          <dl className="ck-sum">
            <div><dt>{plural(cart.length, "disc")}</dt><dd>$0.00</dd></div>
            <div><dt>{SHIPPING[service].name}</dt><dd>{cents > 0 ? dollars(cents) : "Free"}</dd></div>
          </dl>
          <p className="ck-total" role="status"><strong>{dollars(cents)} today</strong><span>{cents > 0 ? "Discs are included in your plan" : "Included in your plan"}</span></p>
          <div className="ck-terms">
            <Choice name="terms" aria-invalid={errors.terms ? true : undefined} aria-describedby={errors.terms ? "terms-error" : undefined} disabled={busy} label={<>I accept the <Link prefetch={false} href="/terms-and-conditions" target="_blank">terms and conditions</Link></>} />
            {errors.terms ? <p id="terms-error" className="ui-error" role="alert">{errors.terms}</p> : null}
          </div>
          {problem ? (
            <div className="ck-problem" tabIndex={-1}><Notice
              tone="bad"
              action={cartProblem
                ? <ButtonLink size="sm" href="/cart">Open your order</ButtonLink>
                : cardProblem && !newCard ? <Button size="sm" onClick={() => { setProblem(null); setNewCard(true); catchFocus(".ck fieldset .ui-btn"); }}>Use another card</Button> : null}
            >
              {problem.text}
            </Notice></div>
          ) : null}
          {order.slot === 1 ? <p className="ck-small">Your box ships when order 2 is in.</p> : null}
          <Button type="submit" look="primary" block busy={busy}>Place order {order.slot}</Button>
          <p className="ck-small">We send updates about this order to {email}.</p>
          <p className="ck-small">Preview: no real orders or payments</p>
        </aside>
      </form>
    </>
  );
}

const brand = (name: string) => ({ visa: "Visa", mastercard: "Mastercard", amex: "American Express", discover: "Discover" })[name] ?? "card";

function sameAddress(a: AddressRecord, b: AddressRecord): boolean {
  return (["fullName", "line1", "line2", "city", "region", "postalCode"] as const).every((key) => (a[key] ?? "") === (b[key] ?? ""));
}
