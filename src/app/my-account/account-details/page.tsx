import type { Metadata } from "next";
import { ActionDialog } from "@/components/account/ActionDialog";
import { NotConfirmed } from "@/components/account/ConfirmEmail";
import { EmailForm, NameForm, PasswordForm } from "@/components/account/DetailsForms";
import { accountMember } from "@/components/account/session";
import { deliveryIsLive } from "@/lib/mail/delivery";
import { pageMeta } from "@/lib/seo";
import { changeEmailAction, changePasswordAction, logoutEverywhereAction, saveNameAction, sendConfirmLinkAction } from "../actions";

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
          <div><h2 id="details-email" className="ui-h3">Email</h2><p className="acc-muted">Shipping, return and fee emails go here.</p>{member.emailConfirmed ? null : <NotConfirmed action={sendConfirmLinkAction} live={deliveryIsLive()} />}</div>
          <EmailForm action={changeEmailAction} email={member.email} />
        </section>
        <section aria-labelledby="details-password">
          <div><h2 id="details-password" className="ui-h3">Password</h2><p className="acc-muted">A new password logs you out on your other devices.</p></div>
          <PasswordForm action={changePasswordAction} username={member.username} />
        </section>
        <section aria-labelledby="details-devices">
          <div><h2 id="details-devices" className="ui-h3">Devices</h2><p className="acc-muted">Lost a phone, or logged in on a computer that isn&apos;t yours?</p></div>
          <div>
            <div>
              <ActionDialog label="Log out on all devices" look="secondary" title="Log out on all devices?" confirm="Log out on all devices" action={logoutEverywhereAction}>
                <p>This logs you out everywhere, also here. Your password stays the same.</p>
              </ActionDialog>
            </div>
          </div>
        </section>
      </div>
    </>
  );
}
