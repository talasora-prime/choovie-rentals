import type { Metadata } from "next";
import { AuthCase } from "@/components/account/AuthCase";
import { ConfirmEmailForm } from "@/components/account/ConfirmEmail";
import { ButtonLink } from "@/components/ui";
import { readConfirmLink } from "@/lib/auth/confirm-email";
import { pageMeta } from "@/lib/seo";
import { confirmEmailAction } from "../actions";

export const metadata: Metadata = { ...pageMeta({ title: "Confirm your email", path: "/my-account/confirm-email", personal: true }), referrer: "no-referrer" };

/** A button and not only the visit: mail programs open links by themselves to check them. */
export default async function Page({ searchParams }: { searchParams: Promise<{ token?: string | string[] }> }) {
  const { token } = await searchParams;
  const member = typeof token === "string" ? await readConfirmLink(token) : null;
  if (!member) {
    return (
      <AuthCase open={null} title="This link doesn't work anymore" lede={<p>It has expired, or your email address has changed since.</p>}>
        <ButtonLink href="/my-account/account-details" look="primary" block>Get a new link</ButtonLink>
      </AuthCase>
    );
  }
  return (
    <AuthCase open={null} title="Confirm your email" lede={<p>Is <strong>{member.email}</strong> your address?</p>}>
      <ConfirmEmailForm action={confirmEmailAction} token={token as string} />
    </AuthCase>
  );
}
