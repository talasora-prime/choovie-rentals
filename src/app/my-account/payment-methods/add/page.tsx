import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AddCard } from "@/components/account/AddCard";
import { accountMember } from "@/components/account/session";
import { gatewayName } from "@/lib/payments";
import { pageMeta } from "@/lib/seo";

export const metadata: Metadata = pageMeta({ title: "Add a card", path: "/my-account/payment-methods/add", personal: true });

export default async function Page() {
  await accountMember("/my-account/payment-methods/add");
  if (gatewayName() === "preview") redirect("/my-account/payment-methods");
  return (
    <>
      <h1 className="acc-h1">Add a card</h1>
      <p className="acc-lede">Nothing is charged now. The card goes to Stripe, and we never see its number.</p>
      <AddCard />
    </>
  );
}
