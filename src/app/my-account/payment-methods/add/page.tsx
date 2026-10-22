import { redirect } from "next/navigation";
import { getSessionMember } from "@/lib/account/member";
import { addPaymentMethodAction } from "../../actions";
import { AddPaymentForm } from "../../account-forms";

function cardFieldReady(key: string) {
  return key.startsWith("pk_test_") && !key.includes("_live") && key.length >= "pk_test_".length + 12;
}

export default async function AddPaymentMethodPage() {
  const member = await getSessionMember();
  if (!member) redirect("/my-account?next=/my-account/payment-methods/add");
  const publishableKey = process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY ?? "";
  return <AddPaymentForm action={addPaymentMethodAction} cardReady={cardFieldReady(publishableKey)} />;
}
