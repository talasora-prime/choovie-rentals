"use client";

import { useRouter } from "next/navigation";
import { SaveCard } from "@/components/commerce/SaveCard";
import { ButtonLink } from "@/components/ui";

export function AddCard() {
  const router = useRouter();
  return (
    <div className="acc-form">
      <SaveCard label="Save card" onSaved={() => { router.push("/my-account/payment-methods?saved=1"); router.refresh(); }} />
      <div><ButtonLink href="/my-account/payment-methods" look="quiet">Go back</ButtonLink></div>
    </div>
  );
}
