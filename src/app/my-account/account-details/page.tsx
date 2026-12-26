import type { Metadata } from "next";
import { EmailForm, NameForm, PasswordForm } from "@/components/account/DetailsForms";
import { accountMember } from "@/components/account/session";
import { pageMeta } from "@/lib/seo";
import { changeEmailAction, changePasswordAction, saveNameAction } from "../actions";

export const metadata: Metadata = pageMeta({ title: "Account details", path: "/my-account/account-details", personal: true });

export default async function Page() {
  const member = await accountMember("/my-account/account-details");
  return (
    <>
      <h1 className="acc-h1">Account details</h1>
      <div className="acc-groups">
        <section aria-labelledby="details-name">
          <div><h2 id="details-name" className="ui-h3">Name</h2><p className="acc-muted">Your username is <span className="acc-number">{member.username}</span>. You can log in with it or with your email.</p></div>
          <NameForm action={saveNameAction} name={member.name ?? ""} />
        </section>
        <section aria-labelledby="details-email">
          <div><h2 id="details-email" className="ui-h3">Email</h2><p className="acc-muted">Shipping, return and fee emails go here.</p></div>
          <EmailForm action={changeEmailAction} email={member.email} />
        </section>
        <section aria-labelledby="details-password">
          <div><h2 id="details-password" className="ui-h3">Password</h2><p className="acc-muted">A new password logs you out on your other devices.</p></div>
          <PasswordForm action={changePasswordAction} username={member.username} />
        </section>
      </div>
    </>
  );
}
