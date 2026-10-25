"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { CardElement, Elements, useElements, useStripe } from "@stripe/react-stripe-js";
import { loadStripe } from "@stripe/stripe-js";
import type { PostalAddress, RentalOrder } from "@/lib/checkout/types";

const appearance = {
  theme: "night" as const,
  variables: {
    colorPrimary: "#c9953a",
    colorBackground: "#0b0826",
    colorText: "#ffffff",
    borderRadius: "5px",
  },
};

export function PriorityCard({
  publishableKey,
  clientSecret,
  idempotencyKey,
  paymentIntentId,
  billing,
  delivery,
  agreed,
  autoFocus = false,
  onOrder,
  onDeclined,
  onMessage,
  children,
}: {
  publishableKey: string;
  clientSecret: string;
  idempotencyKey: string;
  paymentIntentId: string;
  billing: PostalAddress;
  delivery: PostalAddress;
  agreed: boolean;
  autoFocus?: boolean;
  onOrder: (order: RentalOrder, cartCount?: number) => void;
  onDeclined?: () => void;
  onMessage: (message: string) => void;
  children?: ReactNode;
}) {
  const stripePromise = useMemo(() => (publishableKey ? loadStripe(publishableKey) : null), [publishableKey]);
  if (!publishableKey || !stripePromise) {
    return <p role="alert">Priority test checkout needs a publishable test key.</p>;
  }
  return (
    <Elements stripe={stripePromise} options={{ appearance }}>
      <CardFields
        clientSecret={clientSecret}
        idempotencyKey={idempotencyKey}
        paymentIntentId={paymentIntentId}
        billing={billing}
        delivery={delivery}
        agreed={agreed}
        autoFocus={autoFocus}
        onOrder={onOrder}
        onDeclined={onDeclined}
        onMessage={onMessage}
      >
        {children}
      </CardFields>
    </Elements>
  );
}

function CardFields({
  clientSecret,
  idempotencyKey,
  paymentIntentId,
  billing,
  delivery,
  agreed,
  autoFocus = false,
  onOrder,
  onDeclined,
  onMessage,
  children,
}: {
  clientSecret: string;
  idempotencyKey: string;
  paymentIntentId: string;
  billing: PostalAddress;
  delivery: PostalAddress;
  agreed: boolean;
  autoFocus?: boolean;
  onOrder: (order: RentalOrder, cartCount?: number) => void;
  onDeclined?: () => void;
  onMessage: (message: string) => void;
  children?: ReactNode;
}) {
  const stripe = useStripe();
  const elements = useElements();
  const [pending, setPending] = useState(false);

  useEffect(() => {
    if (!autoFocus) return;
    elements?.getElement(CardElement)?.focus();
  }, [autoFocus, elements]);

  async function pay() {
    if (!agreed) {
      onMessage("Agree to the terms and conditions to place the order.");
      return;
    }
    if (!stripe || !elements || pending) return;
    setPending(true);
    onMessage("");
    const card = elements.getElement(CardElement);
    if (!card) {
      onMessage("The card field is not ready. Try again.");
      setPending(false);
      return;
    }
    const result = await stripe.confirmCardPayment(
      clientSecret,
      { payment_method: { card }, return_url: `${window.location.origin}/checkout/return` },
      { handleActions: true },
    );
    if (result.error) {
      const declined = result.error.code === "card_declined" || Boolean(result.error.decline_code);
      if (declined && onDeclined) onDeclined();
      else onMessage(result.error.message ?? "The card was not charged. Your cart and address are unchanged.");
      setPending(false);
      return;
    }
    if (result.paymentIntent.status !== "succeeded") {
      const unfinished = result.paymentIntent.status === "canceled" ? "The payment was canceled." : "The payment is still processing.";
      onMessage(`${unfinished} Your cart and address are unchanged.`);
      setPending(false);
      return;
    }
    try {
      const response = await fetch("/api/checkout/confirm", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ idempotencyKey, paymentIntentId, billing, delivery, termsAccepted: true }),
      });
      const body = (await response.json().catch(() => null)) as { error?: string; order?: RentalOrder; cartCount?: number } | null;
      if (!response.ok || !body?.order) {
        onMessage(body?.error ?? "The payment succeeded, but the order was not recorded. Refresh this page.");
        setPending(false);
        return;
      }
      onOrder(body.order, body.cartCount);
    } catch {
      onMessage("The payment succeeded, but the order was not recorded. Refresh this page.");
      setPending(false);
    }
  }

  return (
    <div className="grid gap-3">
      <h2 className="text-base font-semibold">Credit or Debit Card</h2>
      <p className="text-xs text-muted">Visa · Mastercard · American Express · Discover</p>
      <div className="rounded-md border border-line bg-night px-3 py-3">
        <CardElement
          options={{
            hidePostalCode: false,
            style: {
              base: { color: "#ffffff", fontSize: "16px", "::placeholder": { color: "#a9a5c8" } },
              invalid: { color: "#e3b765" },
            },
          }}
        />
      </div>
      <p className="text-sm text-muted">Use a Stripe test card. This sandbox does not charge a real card. The test charge is $4.99.</p>
      {children}
      <button type="button" className="btn min-h-11 w-full justify-center" onClick={() => void pay()} disabled={!stripe || !elements || pending} aria-busy={pending}>
        {pending ? "Confirming payment…" : "Pay $4.99"}
      </button>
    </div>
  );
}
