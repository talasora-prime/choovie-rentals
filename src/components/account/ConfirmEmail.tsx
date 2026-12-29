"use client";

import { ButtonLink } from "@/components/ui";
import { FormMessage, SubmitButton } from "./fields";
import type { FormAction } from "./form-state";
import { useForm } from "./useForm";

export function ConfirmEmailForm({ action, token }: { action: FormAction; token: string }) {
  const { form, state, busy } = useForm(action);
  return (
    <form {...form} className="acc-form">
      <FormMessage state={state} />
      <input type="hidden" name="token" value={token} />
      {state.status === "done" ? <ButtonLink href="/my-account" look="primary" block>Go to My Account</ButtonLink> : <SubmitButton busy={busy} block>Yes, confirm</SubmitButton>}
    </form>
  );
}

/** Under Account details, as long as the address is not confirmed. `live`: emails leave this site. */
export function NotConfirmed({ action, live }: { action: FormAction; live: boolean }) {
  const { form, state, busy } = useForm(action);
  if (!live) return <p className="acc-muted">Not confirmed yet. This preview sends no emails, so there is no link to open.</p>;
  return (
    <form {...form} className="acc-form">
      <FormMessage state={state} />
      <p className="acc-muted">Not confirmed yet. Open the link we sent you, so we know our emails reach you.</p>
      <div><SubmitButton busy={busy} look="secondary">Send the link again</SubmitButton></div>
    </form>
  );
}
