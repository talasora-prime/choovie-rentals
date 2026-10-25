"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

export default function CheckoutReturnPage() {
  const router = useRouter();
  const [message, setMessage] = useState("Checking the payment…");

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const paymentIntentId = params.get("payment_intent") ?? "";
    const redirectStatus = params.get("redirect_status");
    if (!paymentIntentId) {
      setMessage("The payment could not be found.");
      return;
    }
    if (redirectStatus === "failed") {
      setMessage("The card was not charged. Your cart and address are unchanged.");
      return;
    }
    void fetch("/api/checkout/confirm", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ paymentIntentId, termsAccepted: true }),
    })
      .then(async (response) => {
        const body = (await response.json().catch(() => null)) as { error?: string; order?: { id?: string } } | null;
        if (response.ok && body?.order?.id) {
          router.replace(`/checkout?order=${encodeURIComponent(body.order.id)}`);
          return;
        }
        setMessage(body?.error ?? "The payment is not complete. Your cart and address are unchanged.");
      })
      .catch(() => setMessage("The payment is not complete. Your cart and address are unchanged."));
  }, [router]);

  return (
    <section className="w-full px-4 py-10 xl:px-28">
      <h1 className="text-3xl font-bold">Checkout</h1>
      <p role="status" className="mt-6 max-w-xl text-sm">
        {message}
      </p>
      <a href="/checkout" className="btn mt-6">
        Back to checkout
      </a>
    </section>
  );
}
