"use client";

import { Elements, PaymentElement, useElements, useStripe } from "@stripe/react-stripe-js";
import type { Appearance, Stripe } from "@stripe/stripe-js";
import { useEffect, useImperativeHandle, useState, type Ref } from "react";
import { Notice } from "@/components/ui";
import { saveCardAction, startCardSetupAction } from "@/lib/payments/card-actions";
import { browserStripe, type Outcome } from "./stripe-browser";

export type CardFieldsHandle = {
  /** Check the card with the bank and save it to the account. Nothing is charged. */
  save(): Promise<Outcome>;
  /** For a payment with this card: what the server needs to charge and keep it, in one confirmation at the bank. Only with `amountCents`. */
  token(): Promise<{ ok: true; token: string } | { ok: false; error: string }>;
};

const DECLINED = "Your card was declined. Check the details or use another card.";
const NOT_READ = "We couldn't read that card. Check your connection and try again.";
const NOT_SAVED = { ok: false as const, error: "We couldn't save that card. Check your connection and try again." };

/**
 * Stripe's card fields, without a button. Your own button calls `ref.current.save()`, or `token()` when `amountCents` is paid with it.
 * Render it only when payments are connected (gatewayName() is "stripe").
 */
export function CardFields({ ref, amountCents = 0, onReady }: { ref: Ref<CardFieldsHandle>; amountCents?: number; onReady?: (ready: boolean) => void }) {
  const [stripe, setStripe] = useState<Stripe | null | "failed">(null);
  useEffect(() => {
    let here = true;
    browserStripe()
      .then((loaded) => here && setStripe(loaded ?? "failed"))
      .catch(() => here && setStripe("failed"));
    return () => {
      here = false;
    };
  }, []);

  if (stripe === "failed") return <Notice tone="bad">The card form didn&apos;t load. Check your connection and reload this page.</Notice>;
  if (!stripe) return <CardSkeleton />;
  const use = amountCents > 0 ? { mode: "payment" as const, amount: amountCents, setupFutureUsage: "off_session" as const } : { mode: "setup" as const };
  return (
    <Elements key={use.mode} stripe={stripe} options={{ ...use, currency: "usd", allowedPaymentMethodTypes: ["card"], appearance: readAppearance(), loader: "never" }}>
      <Fields ref={ref} onReady={onReady} />
    </Elements>
  );
}

function CardSkeleton() {
  return (
    <div className="grid gap-4" role="status" aria-label="Loading the card form">
      {["Card number", "Expiration date and security code"].map((name) => (
        <div key={name} className="h-[4.75rem] rounded-md bg-raised motion-safe:animate-pulse" />
      ))}
    </div>
  );
}

function Fields({ ref, onReady }: { ref: Ref<CardFieldsHandle>; onReady?: (ready: boolean) => void }) {
  const stripe = useStripe();
  const elements = useElements();
  const [ready, setReady] = useState(false);

  useImperativeHandle(ref, () => ({
    async save(): Promise<Outcome> {
      if (!stripe || !elements) return NOT_SAVED;
      const checked = await elements.submit();
      if (checked.error) return { ok: false, error: checked.error.message ?? "Check the card details." };
      const setup = await startCardSetupAction().catch(() => NOT_SAVED);
      if (!setup.ok) return setup;
      const confirmed = await stripe.confirmSetup({ elements, clientSecret: setup.clientSecret, redirect: "if_required", confirmParams: { return_url: window.location.href } });
      if (confirmed.error) return { ok: false, error: confirmed.error.code === "card_declined" ? DECLINED : (confirmed.error.message ?? NOT_SAVED.error) };
      return saveCardAction(confirmed.setupIntent.id).catch(() => NOT_SAVED);
    },
    async token() {
      if (!stripe || !elements) return NOT_SAVED;
      const checked = await elements.submit();
      if (checked.error) return { ok: false, error: checked.error.message ?? "Check the card details." };
      const made = await stripe.createConfirmationToken({ elements });
      return made.error ? { ok: false, error: made.error.message ?? NOT_READ } : { ok: true, token: made.confirmationToken.id };
    },
  }));

  return (
    <div>
      {ready ? null : <CardSkeleton />}
      <div hidden={!ready}>
        <PaymentElement
          options={{ layout: "tabs", terms: { card: "never" }, wallets: { link: "never", applePay: "never", googlePay: "never" } }}
          onReady={() => {
            setReady(true);
            onReady?.(true);
          }}
        />
      </div>
    </div>
  );
}

/** The fields live in Stripe's frame, so our colors are handed over by value. */
function readAppearance(): Appearance {
  const css = getComputedStyle(document.documentElement);
  const color = (name: string, fallback: string) => css.getPropertyValue(name).trim() || fallback;
  return {
    theme: "night",
    variables: {
      colorPrimary: color("--color-gold-soft", "#e0b566"),
      colorBackground: color("--color-panel", "#0c0828"),
      colorText: "#ffffff",
      colorTextSecondary: color("--color-soft", "#cfcce2"),
      colorDanger: color("--color-bad", "#ff8f8f"),
      fontSizeBase: "16px",
      borderRadius: "6px",
    },
  };
}
