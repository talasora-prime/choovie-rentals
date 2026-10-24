import { redirect } from "next/navigation";
import { listAddresses } from "@/lib/account/addresses";
import { getSessionMember } from "@/lib/account/member";
import { addressSavedNotice, AddressesView } from "../addresses-view";

export default async function AddressesPage({ searchParams }: { searchParams: Promise<{ saved?: string }> }) {
  const member = await getSessionMember();
  if (!member) redirect("/my-account?next=/my-account/addresses");
  const notice = addressSavedNotice((await searchParams).saved);
  return <AddressesView addresses={await listAddresses(member.id)} notice={notice} />;
}
