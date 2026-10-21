import { redirect } from "next/navigation";
import { listAddresses } from "@/lib/account/addresses";
import { getSessionMember } from "@/lib/account/member";
import { saveAddressAction } from "../../actions";
import { AddressForm } from "../../account-forms";

export default async function ShippingAddressPage() {
  const member = await getSessionMember();
  if (!member) redirect("/my-account?next=/my-account/addresses/shipping");
  const rows = await listAddresses(member.id);
  return <AddressForm kind="shipping" address={rows.find((row) => row.kind === "shipping") ?? null} action={saveAddressAction} />;
}
