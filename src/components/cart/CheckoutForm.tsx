"use client";

import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import Link from "next/link";
import { ChevronRight, CircleCheck, CreditCard, Lock, RefreshCw, ShieldCheck } from "lucide-react";
import type { CartLine } from "@/lib/cart/types";
import { dollars } from "@/lib/plans";
import { PriorityCard } from "@/components/cart/PriorityCard";
import {
  GROUND_SHIPPING,
  PRIORITY_SHIPPING,
  PRIORITY_SHIPPING_CENTS,
  type PostalAddress,
  type RentalOrder,
  type ShippingMethod,
} from "@/lib/checkout/types";

const fieldClass = "w-full rounded-md border border-line bg-night px-3 py-2.5 text-sm text-white";
const cardClass = "rounded-xl border border-line bg-panel p-4 sm:p-5";

type Draft = PostalAddress;

/** Idempotency key for this checkout. randomUUID is missing on plain HTTP origins that are not localhost. */
function createIdempotencyKey(): string {
  const webCrypto = globalThis.crypto;
  if (webCrypto && typeof webCrypto.randomUUID === "function") return webCrypto.randomUUID();
  const bytes = new Uint8Array(16);
  if (webCrypto && typeof webCrypto.getRandomValues === "function") webCrypto.getRandomValues(bytes);
  else {
    for (let index = 0; index < bytes.length; index += 1) bytes[index] = Math.floor(Math.random() * 256);
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function publishCartCount(count: unknown) {
  if (typeof count !== "number" || !Number.isFinite(count)) return;
  window.dispatchEvent(new CustomEvent("choovie-cart-count", { detail: Math.max(0, count) }));
}

function blankAddress(): Draft {
  return {
    fullName: "",
    email: "",
    line1: "",
    line2: "",
    city: "",
    region: "",
    postalCode: "",
    country: "United States",
    phone: "",
  };
}

function splitName(fullName: string) {
  const trimmed = fullName.trim();
  const index = trimmed.indexOf(" ");
  if (index === -1) return { firstName: trimmed, lastName: "" };
  return { firstName: trimmed.slice(0, index), lastName: trimmed.slice(index + 1) };
}

function joinName(firstName: string, lastName: string) {
  return [firstName.trim(), lastName.trim()].filter(Boolean).join(" ");
}

function sameShipment(left: Draft, right: Draft) {
  return (
    left.fullName === right.fullName &&
    left.email === right.email &&
    left.line1 === right.line1 &&
    left.line2 === right.line2 &&
    left.city === right.city &&
    left.region === right.region &&
    left.postalCode === right.postalCode &&
    left.country === right.country
  );
}

const BILLING_FIELDS: { key: keyof Draft; label: string; autoComplete: string; type?: string; required?: boolean; placeholder?: string }[] = [
  { key: "fullName", label: "Full name", autoComplete: "name" },
  { key: "email", label: "Email", autoComplete: "email", type: "email" },
  { key: "line1", label: "Street address", autoComplete: "address-line1" },
  { key: "line2", label: "Address line 2", autoComplete: "address-line2", required: false },
  { key: "city", label: "City", autoComplete: "address-level2" },
  { key: "region", label: "State", autoComplete: "address-level1" },
  { key: "postalCode", label: "ZIP code", autoComplete: "postal-code" },
  { key: "phone", label: "Phone", autoComplete: "tel", type: "tel", placeholder: "(608) 555-0192" },
  { key: "country", label: "Country", autoComplete: "country-name" },
];

const DELIVERY_FIELDS: { key: keyof Draft; label: string; autoComplete: string; type?: string; required?: boolean }[] = [
  { key: "fullName", label: "Full name", autoComplete: "shipping name" },
  { key: "email", label: "Email", autoComplete: "shipping email" },
  { key: "line1", label: "Street address", autoComplete: "shipping address-line1" },
  { key: "line2", label: "Address line 2", autoComplete: "shipping address-line2", required: false },
  { key: "city", label: "City", autoComplete: "shipping address-level2" },
  { key: "region", label: "State", autoComplete: "shipping address-level1" },
  { key: "postalCode", label: "ZIP code", autoComplete: "shipping postal-code" },
  { key: "country", label: "Country", autoComplete: "shipping country-name" },
];

const WIDE_FIELDS = new Set<keyof Draft>(["fullName", "email", "line1", "line2"]);

function SplitNameFields({
  id,
  fullName,
  onChange,
  shipping,
}: {
  id: string;
  fullName: string;
  onChange: (fullName: string) => void;
  shipping: boolean;
}) {
  const initial = splitName(fullName);
  const [firstName, setFirstName] = useState(initial.firstName);
  const [lastName, setLastName] = useState(initial.lastName);
  return (
    <div className="grid gap-3 sm:col-span-2 sm:grid-cols-2">
      <div className="grid gap-1">
        <div className="flex items-baseline gap-1">
          <label htmlFor={`${id}-first`} className="text-sm font-semibold">
            First name
          </label>
          <span aria-hidden="true" className="text-gold">*</span>
        </div>
        <input
          id={`${id}-first`}
          name={`${id}-first`}
          value={firstName}
          required
          autoComplete={shipping ? "shipping given-name" : "given-name"}
          onChange={(event) => {
            const next = event.target.value;
            setFirstName(next);
            onChange(joinName(next, lastName));
          }}
          className={fieldClass}
        />
      </div>
      <div className="grid gap-1">
        <div className="flex items-baseline gap-1">
          <label htmlFor={`${id}-last`} className="text-sm font-semibold">
            Last name
          </label>
          <span aria-hidden="true" className="text-gold">*</span>
        </div>
        <input
          id={`${id}-last`}
          name={`${id}-last`}
          value={lastName}
          required
          autoComplete={shipping ? "shipping family-name" : "family-name"}
          onChange={(event) => {
            const next = event.target.value;
            setLastName(next);
            onChange(joinName(firstName, next));
          }}
          className={fieldClass}
        />
      </div>
    </div>
  );
}

const ORDER_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function rememberOrder(orderId: string) {
  if (!ORDER_ID.test(orderId)) return;
  const next = new URL(window.location.href);
  if (next.searchParams.get("order") === orderId) return;
  next.searchParams.set("order", orderId);
  window.history.replaceState(null, "", `${next.pathname}?${next.searchParams.toString()}`);
}

function OutcomeCard({
  titleId,
  title,
  titleClassName,
  live,
  widthClass,
  badge,
  kicker,
  children,
}: {
  titleId: string;
  title: string;
  titleClassName: string;
  live: "status" | "alert";
  widthClass: string;
  badge: ReactNode;
  kicker?: ReactNode;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    node.focus();
    if (typeof node.scrollIntoView === "function") node.scrollIntoView({ block: "center" });
  }, []);
  return (
    <section className="flex w-full justify-center px-4 py-10 sm:py-16">
      <div
        ref={ref}
        tabIndex={-1}
        role={live}
        aria-labelledby={titleId}
        className={`w-full rounded-2xl border border-[rgba(28,36,67,0.6)] bg-[#0d1226] px-6 py-10 text-center shadow-[0_25px_50px_-12px_rgba(0,0,0,0.25)] outline-none focus:outline-none focus-visible:!outline-none sm:px-10 ${widthClass}`}
      >
        {badge}
        {kicker}
        <h2 id={titleId} className={titleClassName}>
          {title}
        </h2>
        {children}
      </div>
    </section>
  );
}

function OutcomeBadge({ tone }: { tone: "confirmed" | "declined" }) {
  const confirmed = tone === "confirmed";
  return (
    <div
      className={`mx-auto flex size-20 items-center justify-center rounded-full ${confirmed ? "bg-[#141b36]" : "bg-[#361415]"}`}
      aria-hidden="true"
    >
      <span
        className={`flex size-14 items-center justify-center rounded-full ${confirmed ? "bg-[rgba(16,185,129,0.1)] text-[#10b981]" : "bg-[rgba(185,16,19,0.1)] text-[#fb7185]"}`}
      >
        {confirmed ? (
          <CircleCheck size={26} />
        ) : (
          <span className="relative">
            <CreditCard size={26} />
            <span className="absolute left-1/2 top-1/2 h-0.5 w-7 -translate-x-1/2 -translate-y-1/2 -rotate-45 rounded-full bg-[#fb7185]" />
          </span>
        )}
      </span>
    </div>
  );
}

function OrderConfirmed({ order }: { order: RentalOrder }) {
  return (
    <OutcomeCard
      titleId="order-confirmed-title"
      title="Order Confirmed!"
      titleClassName="mt-6 text-[24px] font-semibold leading-[29px] tracking-[-0.9px] sm:text-[36px] sm:leading-[51px]"
      live="status"
      widthClass="max-w-[672px]"
      badge={<OutcomeBadge tone="confirmed" />}
    >
      <p className="bg-gradient-to-r from-[#fde68a] via-[#fbbf24] to-[#f59e0b] bg-clip-text text-[24px] font-semibold leading-[29px] tracking-[-0.9px] text-transparent sm:text-[36px] sm:leading-[51px]">
        Thank you for your purchase.
      </p>
      <p className="mx-auto mt-5 inline-flex min-h-[30px] max-w-full flex-wrap items-center justify-center gap-x-2 gap-y-1 rounded-lg border border-[#1c2443] bg-[#070914] px-4 py-1.5">
        <span className="font-heading text-[11px] font-normal uppercase leading-4 tracking-[0.55px] text-[#9ca3af]">Order reference:</span>{" "}
        <span className="break-all text-left font-sans text-[12px] leading-4 tracking-[-0.3px] text-[#fbbf24]">{order.id}</span>
      </p>
      <p className="mx-auto mt-4 max-w-[522px] font-sans text-[16px] leading-6 text-[#9ca3af]">
        These discs have not been shipped. No email was sent.
      </p>
      <Link
        href="/movie-que"
        className="btn mt-6 h-12 w-[208px] justify-center rounded-[12px] bg-[#d99a38] px-4 hover:bg-[#e3b765] sm:w-[174px]"
      >
        Go to Movie Queue
        <ChevronRight size={16} aria-hidden="true" className="sm:hidden" />
      </Link>
    </OutcomeCard>
  );
}

export function CardDeclined({ onRetry, onChangeCard }: { onRetry: () => void; onChangeCard: () => void }) {
  return (
    <OutcomeCard
      titleId="card-declined-title"
      title="Card Declined"
      titleClassName="mt-3 text-[30px] font-semibold leading-9 tracking-[-0.75px]"
      live="alert"
      widthClass="max-w-[576px]"
      badge={<OutcomeBadge tone="declined" />}
      kicker={
        <p className="mx-auto mt-6 inline-flex h-6 items-center gap-2 rounded-full bg-[#141b36] px-3 font-heading text-xs font-semibold uppercase leading-4 tracking-[0.6px] text-[#fb7185]">
          <span className="size-1.5 rounded-full bg-[#f43f5e]" aria-hidden="true" />
          Payment unsuccessful
        </p>
      }
    >
      <p className="mx-auto mt-3 max-w-[494px] font-sans text-sm leading-5 text-[#9ca3af]">
        Your card was declined. No charge was made, and no order was created.
      </p>
      <button
        type="button"
        className="btn mt-6 h-12 w-full justify-center rounded-[12px] bg-[#d99a38] hover:bg-[#e3b765]"
        onClick={onRetry}
      >
        <RefreshCw size={12} aria-hidden="true" />
        Retry payment {PRIORITY_SHIPPING.amountLabel}
      </button>
      <button
        type="button"
        className="btn-outline mt-3 h-12 w-full justify-center rounded-[12px] sm:mt-4 sm:h-auto sm:w-auto sm:rounded-none sm:border-transparent sm:bg-transparent sm:px-0 sm:py-0 sm:text-xs sm:font-normal sm:text-[#94a3b8] sm:hover:border-transparent sm:hover:bg-transparent"
        onClick={onChangeCard}
      >
        Use a different card
      </button>
    </OutcomeCard>
  );
}

function TermsAgreement({
  id,
  agreed,
  onChange,
}: {
  id: string;
  agreed: boolean;
  onChange: (agreed: boolean) => void;
}) {
  return (
    <div className="grid gap-3 border-t border-line pt-4">
      <p className="text-[11px] leading-5 text-muted">
        Your personal data will be used to process your order, support your experience throughout this website, and for other purposes described in our{" "}
        <Link href="/privacy-policy" className="text-gold underline hover:text-gold-soft">
          privacy policy
        </Link>
        .
      </p>
      <div className="flex items-start gap-2">
        <input
          id={id}
          name={id}
          type="checkbox"
          checked={agreed}
          required
          onChange={(event) => onChange(event.target.checked)}
          className="mt-0.5 size-4 accent-[#d99a38]"
        />
        <label htmlFor={id} className="text-xs leading-5 text-[#e2e8f0]">
          I have read and agree to the website{" "}
          <Link href="/terms-and-conditions" className="text-gold underline hover:text-gold-soft">
            terms and conditions
          </Link>
          <span aria-hidden="true" className="text-[#f87171]"> *</span>
        </label>
      </div>
    </div>
  );
}

function AddressFields({
  legend,
  fields,
  value,
  onChange,
}: {
  legend: string;
  fields: typeof BILLING_FIELDS;
  value: Draft;
  onChange: (key: keyof Draft, next: string) => void;
}) {
  const labelId = useId();
  return (
    <fieldset aria-labelledby={labelId} className="grid gap-3 sm:grid-cols-2">
      <legend id={labelId} className="text-base font-semibold sm:col-span-2">
        {legend}
      </legend>
      {fields.map((field) => {
        const id = `${labelId}-${field.key}`;
        if (field.key === "fullName") {
          return (
            <SplitNameFields
              key={field.key}
              id={id}
              shipping={field.autoComplete.startsWith("shipping")}
              fullName={value.fullName}
              onChange={(fullName) => onChange("fullName", fullName)}
            />
          );
        }
        return (
          <div key={field.key} className={`grid gap-1 ${WIDE_FIELDS.has(field.key) ? "sm:col-span-2" : ""}`}>
            <div className="flex items-baseline gap-1">
              <label htmlFor={id} className="text-sm font-semibold">
                {field.label}
              </label>
              {field.required !== false ? (
                <span aria-hidden="true" className="text-gold">
                  *
                </span>
              ) : (
                <span className="text-xs text-muted">(optional)</span>
              )}
            </div>
            <input
              id={id}
              name={id}
              type={field.type ?? "text"}
              value={value[field.key]}
              required={field.required !== false}
              placeholder={field.placeholder}
              autoComplete={field.autoComplete}
              onChange={(event) => onChange(field.key, event.target.value)}
              className={fieldClass}
            />
          </div>
        );
      })}
    </fieldset>
  );
}

export function CheckoutForm({
  lines,
  initialBilling,
  initialDelivery,
  publishableKey = "",
  resume = null,
  placedOrder = null,
}: {
  lines: CartLine[];
  initialBilling?: Draft;
  initialDelivery?: Draft;
  publishableKey?: string;
  resume?: { clientSecret: string; paymentIntentId: string; idempotencyKey: string } | null;
  placedOrder?: RentalOrder | null;
}) {
  const formId = useId();
  const alertRef = useRef<HTMLParagraphElement>(null);
  const paymentRef = useRef<HTMLDivElement>(null);
  const submitting = useRef(false);
  const [idempotencyKey, setIdempotencyKey] = useState(() => resume?.idempotencyKey ?? createIdempotencyKey());
  const [billing, setBilling] = useState<Draft>(initialBilling ?? blankAddress());
  const [delivery, setDelivery] = useState<Draft>(initialDelivery ?? blankAddress());
  const [differentAddress, setDifferentAddress] = useState(() => {
    if (!initialBilling || !initialDelivery) return false;
    return !sameShipment(initialBilling, initialDelivery);
  });
  const [notes, setNotes] = useState("");
  const [agreed, setAgreed] = useState(false);
  const [shippingMethod, setShippingMethod] = useState<ShippingMethod>(resume ? "priority" : "ground");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [order, setOrder] = useState<RentalOrder | null>(placedOrder);
  const [declined, setDeclined] = useState(false);
  const [focusPayment, setFocusPayment] = useState(false);
  const [cardEpoch, setCardEpoch] = useState(0);
  const [card, setCard] = useState<{ clientSecret: string; paymentIntentId: string } | null>(
    resume ? { clientSecret: resume.clientSecret, paymentIntentId: resume.paymentIntentId } : null,
  );

  useEffect(() => {
    if (error) alertRef.current?.focus();
  }, [error]);

  useEffect(() => {
    if (order) rememberOrder(order.id);
  }, [order]);

  useEffect(() => {
    if (!focusPayment) return;
    paymentRef.current?.focus();
  }, [focusPayment, cardEpoch]);

  function returnToPayment() {
    setDeclined(false);
    setError("");
    setFocusPayment(true);
    setCardEpoch((current) => current + 1);
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current) return;
    if (!agreed) {
      setError("Agree to the terms and conditions to place the order.");
      return;
    }
    submitting.current = true;
    setPending(true);
    setError("");
    const shipment = differentAddress ? delivery : billing;
    try {
      const response = await fetch("/api/checkout", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          idempotencyKey,
          shippingMethod,
          billing,
          delivery: shipment,
          notes,
          termsAccepted: true,
          lineIds: lines.map((line) => line.id),
        }),
      });
      const body = (await response.json().catch(() => null)) as {
        error?: string;
        code?: string;
        order?: RentalOrder;
        clientSecret?: string;
        paymentIntentId?: string;
        idempotencyKey?: string;
        cartCount?: number;
      } | null;
      if (body?.idempotencyKey) setIdempotencyKey(body.idempotencyKey);
      if (body?.code === "payment_required" && body.clientSecret && body.paymentIntentId) {
        setCard({ clientSecret: body.clientSecret, paymentIntentId: body.paymentIntentId });
        setError("");
        return;
      }
      if (!response.ok || !body?.order) {
        setError(body?.error ?? "The order could not be placed. Your details are still here. Try again.");
        return;
      }
      setOrder(body.order);
      publishCartCount(body.cartCount);
    } catch {
      setError("The order could not be placed. Your details are still here. Try again.");
    } finally {
      submitting.current = false;
      setPending(false);
    }
  }

  const shippingCents = shippingMethod === "priority" ? PRIORITY_SHIPPING_CENTS : 0;
  const shipment = differentAddress ? delivery : billing;
  const rentalLabel = `${lines.length}x Included ${lines.length === 1 ? "Rental" : "Rentals"}`;
  const showCard = shippingMethod === "priority" && card;

  if (order) return <OrderConfirmed order={order} />;
  if (declined) return <CardDeclined onRetry={returnToPayment} onChangeCard={returnToPayment} />;

  return (
    <section className="w-full px-4 py-10 sm:py-12 xl:px-28">
      <nav aria-label="Breadcrumb" className="text-xs text-muted">
        <ol className="flex flex-wrap items-center gap-2">
          <li>
            <Link href="/" className="hover:text-gold">
              Home
            </Link>
          </li>
          <li aria-hidden="true">
            <ChevronRight size={12} />
          </li>
          <li>
            <Link href="/cart" className="hover:text-gold">
              Rental Cart
            </Link>
          </li>
          <li aria-hidden="true">
            <ChevronRight size={12} />
          </li>
          <li aria-current="page" className="text-white">
            Checkout
          </li>
        </ol>
      </nav>
      <h1 className="mt-4 text-3xl font-bold sm:text-4xl">Checkout</h1>
      <p className="mt-2 max-w-2xl text-sm text-muted">
        Review the discs in this order and choose ground or priority shipping. These are physical disc rentals, and unselected discs stay in your cart.
      </p>

      <form onSubmit={onSubmit} aria-busy={pending} className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start">
          <div className="order-1 flex flex-col gap-1 text-sm text-muted sm:flex-row sm:items-baseline sm:justify-between lg:col-start-1">
            <p>Shipping & Payment (Standard Default Checkout)</p>
            <p>
              {lines.length} {lines.length === 1 ? "disc" : "discs"} in this shipment
              {shippingMethod === "ground" ? " · Disc rentals $0.00 (USPS Ground Included)" : " · Disc rentals $0.00 (USPS Priority Mail selected)"}
            </p>
          </div>

          {error ? (
            <p ref={alertRef} role="alert" tabIndex={-1} className="order-2 rounded-[var(--radius-btn)] border border-gold/60 bg-panel px-4 py-3 text-sm text-gold-soft outline-none lg:col-start-1">
              {error}
            </p>
          ) : null}
          <p aria-live="polite" className="sr-only">
            {pending ? "Placing order…" : ""}
          </p>

          <div className={`order-3 lg:col-start-1 ${cardClass}`}>
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-lg font-semibold">Billing & Delivery Address</h2>
              <p className="text-xs text-muted">Discs ship to this address</p>
            </div>
            <div className="mt-4 grid gap-8">
              <AddressFields
                legend="Billing"
                fields={BILLING_FIELDS}
                value={billing}
                onChange={(key, next) => setBilling((current) => ({ ...current, [key]: next }))}
              />
              <label className="flex items-start gap-2 border-t border-line pt-4 text-sm text-[#cbd5e1]">
                <input
                  type="checkbox"
                  checked={differentAddress}
                  onChange={(event) => setDifferentAddress(event.target.checked)}
                  className="mt-0.5 size-4 accent-[#c9953a]"
                />
                Ship to a different address?
              </label>
              {differentAddress ? (
                <AddressFields
                  legend="Delivery"
                  fields={DELIVERY_FIELDS}
                  value={delivery}
                  onChange={(key, next) => setDelivery((current) => ({ ...current, [key]: next }))}
                />
              ) : null}
            </div>
            <div className="mt-8 grid gap-1">
              <label htmlFor={`${formId}-notes`} className="text-sm font-semibold">
                Order notes (optional)
              </label>
              <textarea
                id={`${formId}-notes`}
                name={`${formId}-notes`}
                value={notes}
                onChange={(event) => setNotes(event.target.value)}
                maxLength={500}
                rows={3}
                placeholder="Notes about your order, e.g. gate code or special notes for delivery."
                className={fieldClass}
              />
            </div>
          </div>

          <fieldset className={`order-4 lg:col-start-1 ${cardClass} grid gap-3`}>
            <legend className="flex flex-wrap items-baseline justify-between gap-2 text-lg font-semibold">
              Disc Shipping Method
              <span className="text-xs font-normal text-muted">Prepaid return sleeves included</span>
            </legend>
            <label className="grid cursor-pointer grid-cols-[auto_minmax(0,1fr)] items-start gap-3 rounded-lg border border-line px-3 py-3 has-[:checked]:border-gold has-[:checked]:bg-night sm:grid-cols-[auto_minmax(0,1fr)_auto]">
              <input
                type="radio"
                name={`${formId}-shipping`}
                value="ground"
                checked={shippingMethod === "ground"}
                onChange={() => setShippingMethod("ground")}
                className="mt-1 accent-[#c9953a]"
              />
              <span>
                <span className="block font-semibold">Free Ground Shipping ({GROUND_SHIPPING.label})</span>
                <span className="mt-1 block text-sm text-muted">Estimated delivery: 2-4 business days. Includes prepaid tracked mailers for returning discs.</span>
              </span>
              <span className="col-start-2 text-sm font-semibold text-[#3DDC97] sm:col-start-auto">{GROUND_SHIPPING.amountLabel}</span>
            </label>
            <label className="grid cursor-pointer grid-cols-[auto_minmax(0,1fr)] items-start gap-3 rounded-lg border border-line px-3 py-3 has-[:checked]:border-gold has-[:checked]:bg-night sm:grid-cols-[auto_minmax(0,1fr)_auto]">
              <input
                type="radio"
                name={`${formId}-shipping`}
                value="priority"
                checked={shippingMethod === "priority"}
                onChange={() => setShippingMethod("priority")}
                aria-describedby={`${formId}-priority-note`}
                className="mt-1 accent-[#c9953a]"
              />
              <span>
                <span className="block font-semibold">{PRIORITY_SHIPPING.label} (Expedited 1-2 Days)</span>
                <span className="mt-1 block text-sm text-muted">Priority dispatch from the closest fulfillment hub with priority scan and rapid replacement turnaround.</span>
              </span>
              <span className="col-start-2 text-sm font-semibold text-gold sm:col-start-auto">{PRIORITY_SHIPPING.amountLabel}</span>
            </label>
            <p id={`${formId}-priority-note`} className="text-sm text-muted">
              {shippingMethod === "priority"
                ? "Priority shipping is $4.99 in Stripe test mode. Rental lines stay $0.00."
                : "Ground shipping is free."}
            </p>
          </fieldset>

          <div
            ref={paymentRef}
            tabIndex={-1}
            role="region"
            aria-labelledby={`${formId}-payment`}
            className={`order-6 lg:col-start-1 ${cardClass} outline-none`}
          >
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 id={`${formId}-payment`} className="text-lg font-semibold">Payment Options</h2>
              <p className="text-xs text-muted">Visa · Mastercard · American Express · Discover</p>
            </div>
            {showCard ? (
              <div className="mt-4">
                <PriorityCard
                  key={`${card.paymentIntentId}-${cardEpoch}`}
                  autoFocus={focusPayment}
                  publishableKey={publishableKey}
                  clientSecret={card.clientSecret}
                  idempotencyKey={idempotencyKey}
                  paymentIntentId={card.paymentIntentId}
                  billing={billing}
                  delivery={shipment}
                  agreed={agreed}
                  onOrder={(placed, cartCount) => {
                    setOrder(placed);
                    setDeclined(false);
                    setCard(null);
                    setError("");
                    publishCartCount(cartCount);
                  }}
                  onDeclined={() => {
                    setError("");
                    setDeclined(true);
                  }}
                  onMessage={setError}
                >
                  <TermsAgreement id={`${formId}-terms`} agreed={agreed} onChange={setAgreed} />
                </PriorityCard>
              </div>
            ) : (
              <div className="mt-4 grid gap-4">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <p className="text-sm font-semibold">Credit or Debit Card</p>
                  <p className="text-xs text-muted">Instant activation</p>
                </div>
                <p className="text-sm text-muted">
                  {shippingMethod === "priority"
                    ? "Place the order to open the Stripe test card field. Rental lines stay $0.00."
                    : "Ground shipping does not charge a card. Disc rentals stay $0.00."}
                </p>
                <TermsAgreement id={`${formId}-terms`} agreed={agreed} onChange={setAgreed} />
                <button
                  type="submit"
                  className="btn min-h-11 w-full justify-center"
                  disabled={pending}
                  aria-label={pending ? "Placing order…" : "Place order"}
                >
                  <Lock size={16} aria-hidden="true" />
                  {pending ? "Placing order…" : `Place order — ${dollars(shippingCents)}`}
                </button>
              </div>
            )}
          </div>

        <aside className={`order-5 h-fit lg:sticky lg:top-6 lg:col-start-2 lg:row-span-8 lg:row-start-1 ${cardClass}`}>
          <h2 className="text-lg font-semibold">Your Order</h2>
          <ul className="mt-4 grid gap-3 border-b border-line pb-4 text-sm">
            {lines.map((line) => (
              <li key={line.id} className="flex items-start justify-between gap-3">
                <span className="min-w-0 break-words">
                  <span className="block font-semibold">{line.title}</span>
                  <span className="mt-0.5 block text-muted">{line.format}</span>
                </span>
                <span className="shrink-0 font-semibold text-[#3DDC97]">{dollars(line.priceCents)}</span>
              </li>
            ))}
          </ul>
          <dl className="mt-4 grid gap-3 text-sm">
            <div className="flex items-baseline justify-between gap-4">
              <dt className="text-muted">Subtotal</dt>
              <dd>$0.00</dd>
            </div>
            <div className="flex items-baseline justify-between gap-4">
              <dt className="text-muted">{rentalLabel}</dt>
              <dd className="text-[#3DDC97]">$0.00</dd>
            </div>
            <div className="flex items-baseline justify-between gap-4">
              <dt className="text-muted">{shippingMethod === "ground" ? "Estimated USPS Ground Shipping" : PRIORITY_SHIPPING.label}</dt>
              <dd className="text-right">{shippingMethod === "ground" ? "FREE" : PRIORITY_SHIPPING.amountLabel}</dd>
            </div>
            <div className="flex items-baseline justify-between gap-4 border-b border-line pb-3">
              <dt className="text-muted">Taxes (Calculated at checkout)</dt>
              <dd>$0.00</dd>
            </div>
            <div className="flex items-baseline justify-between gap-4">
              <dt className="text-base font-semibold">Total</dt>
              <dd className="text-2xl font-bold text-gold">{dollars(shippingCents)}</dd>
            </div>
          </dl>
          <p className="mt-1 text-xs text-muted">
            {shippingMethod === "priority"
              ? `Priority shipping is a one-time ${dollars(PRIORITY_SHIPPING_CENTS)} Stripe test charge. Rental lines stay $0.00.`
              : "Ground shipping is free. Disc rentals stay $0.00."}
          </p>
          <p className="mt-3 flex items-center gap-2 text-xs text-muted">
            <Lock size={12} aria-hidden="true" className="text-[#3DDC97]" />
            256-bit Encrypted
          </p>
          <div className="mt-4 flex items-start gap-2 rounded-lg border border-line bg-night px-3 py-3 text-sm">
            <ShieldCheck size={16} className="mt-0.5 shrink-0 text-gold" aria-hidden="true" />
            <p>
              <span className="font-semibold">Choose Scratch-Free Guarantee.</span> All 4K discs are laser-inspected before transit. Free instant disc swaps.
            </p>
          </div>
        </aside>
      </form>
    </section>
  );
}
