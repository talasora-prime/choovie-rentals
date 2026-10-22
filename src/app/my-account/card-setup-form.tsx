"use client";

import { CardElement, Elements, useElements, useStripe } from "@stripe/react-stripe-js";
import { loadStripe } from "@stripe/stripe-js";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useRef, useState } from "react";
import { AccountIcon } from "./account-icon";
import { accountFieldClass, accountLabelClass, accountPanelClass } from "./ui";

const countries = [
  { name: "United States", code: "US" },
  { name: "Canada", code: "CA" },
  { name: "United Kingdom", code: "GB" },
  { name: "Australia", code: "AU" },
] as const;

export function CardSetupForm({ publishableKey }: { publishableKey: string }) {
  const stripePromise = useMemo(() => loadStripe(publishableKey), [publishableKey]);
  return (
    <Elements stripe={stripePromise}>
      <CardSetupFields />
    </Elements>
  );
}

function CardSetupFields() {
  const stripe = useStripe();
  const elements = useElements();
  const router = useRouter();
  const idempotencyKey = useRef(crypto.randomUUID());
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cardFocus, setCardFocus] = useState(false);
  const [country, setCountry] = useState<(typeof countries)[number]["name"]>("United States");
  const [postalCode, setPostalCode] = useState("");

  async function saveCard() {
    if (pending) return;
    setError(null);
    if (!postalCode.trim()) {
      setError("Enter the ZIP code.");
      return;
    }
    if (!stripe || !elements) {
      setError("The card setup did not start.");
      return;
    }
    const card = elements.getElement(CardElement);
    if (!card) {
      setError("The card setup did not start.");
      return;
    }
    setPending(true);
    try {
      const setup = await fetch("/api/account/payment-methods/setup", {
        method: "POST",
        headers: { "idempotency-key": idempotencyKey.current },
      });
      const setupBody = (await setup.json().catch(() => null)) as { clientSecret?: string; error?: string } | null;
      if (!setup.ok || !setupBody?.clientSecret) {
        setError(setupBody?.error ?? "The card setup did not start.");
        return;
      }
      const countryCode = countries.find((item) => item.name === country)?.code ?? "US";
      const confirmed = await stripe.confirmCardSetup(setupBody.clientSecret, {
        payment_method: {
          card,
          billing_details: { address: { postal_code: postalCode.trim(), country: countryCode } },
        },
      });
      if (confirmed.error || confirmed.setupIntent?.status !== "succeeded" || !confirmed.setupIntent.id.startsWith("seti_")) {
        setError(confirmed.error?.message ?? "The card was not saved. No charge was made.");
        return;
      }
      const saved = await fetch("/api/account/payment-methods", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ setupIntentId: confirmed.setupIntent.id }),
      });
      const savedBody = (await saved.json().catch(() => null)) as { error?: string } | null;
      if (!saved.ok) {
        setError(savedBody?.error ?? "The card was not saved. No charge was made.");
        return;
      }
      router.push("/my-account/payment-methods");
      router.refresh();
    } catch {
      setError("The card was not saved. No charge was made.");
    } finally {
      setPending(false);
    }
  }

  return (
    <form
      className="grid min-w-0 gap-6"
      onSubmit={(event) => {
        event.preventDefault();
        void saveCard();
      }}
    >
      <div className="grid gap-2">
        <h2 className="text-[22px] font-semibold leading-[30px]">Add payment method</h2>
        <p className="text-sm font-light leading-[23px] text-muted">Add a credit or debit card for future payments.</p>
      </div>
      <section className={accountPanelClass}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <AccountIcon name="payment-card" className="size-5" />
            <h3 className="text-base font-semibold leading-6">Credit / Debit Card</h3>
          </div>
          <p className="text-xs text-muted">Mastercard · Visa · Amex · JCB</p>
        </div>
        <div className="h-px bg-[#302c42]" />
        <label className={accountLabelClass}>
          Card number
          <div
            className={`flex h-[52px] items-center rounded-lg border border-[#302c42] bg-[#07051c] px-4 ${cardFocus ? "outline outline-2 outline-offset-2 outline-[var(--color-gold)]" : ""}`}
          >
            <div className="w-full">
              <CardElement
                options={{
                  disabled: pending,
                  hidePostalCode: true,
                  style: {
                    base: { color: "#ffffff", fontSize: "16px", "::placeholder": { color: "#9a97ac" } },
                    invalid: { color: "#e3b765" },
                  },
                }}
                onFocus={() => setCardFocus(true)}
                onBlur={() => setCardFocus(false)}
              />
            </div>
          </div>
        </label>
        <div className="grid gap-6 sm:grid-cols-2">
          <label className={accountLabelClass} htmlFor="card-country">
            Country
            <select
              id="card-country"
              name="country"
              value={country}
              onChange={(event) => setCountry(event.target.value as (typeof countries)[number]["name"])}
              className={`${accountFieldClass} disabled:cursor-not-allowed disabled:opacity-60`}
              disabled={pending}
            >
              {countries.map((item) => (
                <option key={item.code} value={item.name}>
                  {item.name}
                </option>
              ))}
            </select>
          </label>
          <label className={accountLabelClass} htmlFor="card-postal">
            ZIP code
            <input
              id="card-postal"
              name="postalCode"
              autoComplete="postal-code"
              placeholder="ZIP code"
              value={postalCode}
              onChange={(event) => setPostalCode(event.target.value)}
              required
              className={`${accountFieldClass} disabled:cursor-not-allowed disabled:opacity-60`}
              disabled={pending}
            />
          </label>
        </div>
        <p className="text-sm font-light leading-[23px] text-muted">This saves the card for later. It does not charge you or start a subscription.</p>
      </section>
      <div className="grid gap-4 sm:flex sm:items-center sm:justify-between">
        <Link href="/my-account/payment-methods" className="inline-flex h-11 items-center text-sm font-medium text-gold">
          Back to payment methods
        </Link>
        <div className="grid justify-items-start gap-3 sm:justify-items-end">
          {pending ? (
            <p role="status" className="text-sm">
              Saving the card…
            </p>
          ) : null}
          {error ? (
            <p role="alert" className="text-sm">
              Error: {error}
            </p>
          ) : null}
          <button type="submit" className="btn h-11 w-full justify-center rounded px-6 sm:w-auto" disabled={pending || !stripe} aria-busy={pending}>
            Add payment method
          </button>
        </div>
      </div>
    </form>
  );
}
