import type { Metadata } from "next";
import { AuthCase } from "@/components/account/AuthCase";
import { NewPasswordForm } from "@/components/account/AuthForms";
import { ButtonLink } from "@/components/ui";
import { resetLinkWorks } from "@/lib/auth/reset";
import { pageMeta } from "@/lib/seo";
import { newPasswordAction } from "../actions";

// The address holds a secret, so no other site may see it as the page somebody came from.
export const metadata: Metadata = { ...pageMeta({ title: "Choose a new password", path: "/my-account/reset", personal: true }), referrer: "no-referrer" };

export default async function Page({ searchParams }: { searchParams: Promise<{ token?: string | string[] }> }) {
  const { token } = await searchParams;
  if (typeof token !== "string" || !(await resetLinkWorks(token))) {
    return (
      <AuthCase open={null} title="This link doesn't work anymore" lede={<p>A link works once and only for a while. Ask for a new one.</p>}>
        <ButtonLink href="/my-account/lost-password" look="primary" block>Get a new link</ButtonLink>
      </AuthCase>
    );
  }
  return (
    <AuthCase open={null} title="Choose a new password">
      <NewPasswordForm action={newPasswordAction} token={token} />
    </AuthCase>
  );
}
