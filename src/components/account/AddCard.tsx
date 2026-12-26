"use client";

import { useRouter } from "next/navigation";
import { SaveCard } from "@/components/commerce/SaveCard";
import { ButtonLink, useToast } from "@/components/ui";

export function AddCard() {
  const router = useRouter();
  const toast = useToast();
  return (
    <div className="acc-form">
      <SaveCard label="Save card" onSaved={() => { toast({ text: "Card saved. It is used for your payments now." }); router.push("/my-account/payment-methods"); router.refresh(); }} />
      <div><ButtonLink href="/my-account/payment-methods" look="quiet">Go back</ButtonLink></div>
    </div>
  );
}
