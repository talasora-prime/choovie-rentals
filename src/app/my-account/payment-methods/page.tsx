import { redirect } from "next/navigation";
import { getSessionMember } from "@/lib/account/member";
import { listPaymentMethods } from "@/lib/account/payment-methods";
import { PaymentMethodsView } from "../payment-methods-view";

export default async function PaymentMethodsPage() {
  const member = await getSessionMember();
  if (!member) redirect("/my-account?next=/my-account/payment-methods");
  return <PaymentMethodsView methods={await listPaymentMethods(member.id)} />;
}
