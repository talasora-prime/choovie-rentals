import { redirect } from "next/navigation";
import { listAddresses } from "@/lib/account/addresses";
import { getSessionMember } from "@/lib/account/member";
import { saveAddressAction } from "../../actions";
import { AddressForm } from "../../account-forms";

export default async function BillingAddressPage() {
  const member = await getSessionMember();
  if (!member) redirect("/my-account?next=/my-account/addresses/billing");
  const rows = await listAddresses(member.id);
  return <AddressForm kind="billing" address={rows.find((row) => row.kind === "billing") ?? null} action={saveAddressAction} />;
}
