import { redirect } from "next/navigation";
import { getSessionMember } from "@/lib/account/member";
import { saveDetailsAction } from "../actions";
import { DetailsForm } from "../account-forms";

export default async function AccountDetailsPage({ searchParams }: { searchParams: Promise<{ saved?: string }> }) {
  const member = await getSessionMember();
  if (!member) redirect("/my-account?next=/my-account/account-details");
  const notice = (await searchParams).saved === "1" ? "Account details saved." : null;
  return <DetailsForm member={member} action={saveDetailsAction} notice={notice} />;
}
