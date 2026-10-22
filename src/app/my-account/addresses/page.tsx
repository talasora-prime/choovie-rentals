import { redirect } from "next/navigation";
import { listAddresses } from "@/lib/account/addresses";
import { getSessionMember } from "@/lib/account/member";
import { AddressesView } from "../addresses-view";

export default async function AddressesPage() {
  const member = await getSessionMember();
  if (!member) redirect("/my-account?next=/my-account/addresses");
  return <AddressesView addresses={await listAddresses(member.id)} />;
}
