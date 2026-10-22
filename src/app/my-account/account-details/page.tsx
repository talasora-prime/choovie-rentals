import { redirect } from "next/navigation";
import { getSessionMember } from "@/lib/account/member";
import { saveDetailsAction } from "../actions";
import { DetailsForm } from "../account-forms";

export default async function AccountDetailsPage() {
  const member = await getSessionMember();
  if (!member) redirect("/my-account?next=/my-account/account-details");
  return <DetailsForm member={member} action={saveDetailsAction} />;
}
