"use client";

import { useActionState } from "react";
import type { FormState } from "@/lib/account/form-state";
import { idleForm } from "@/lib/account/form-state";
import { compactButtonClass, compactInputClass, FieldLabel, FormFeedback, PasswordControl } from "./compact-fields";

export function ResetRequestForm({
  action,
}: {
  action: (state: FormState, formData: FormData) => Promise<FormState>;
}) {
  const [state, formAction, pending] = useActionState(action, idleForm);
  return (
    <form action={formAction} className="grid min-w-0 gap-6">
      <div className="grid gap-1.5">
        <FieldLabel htmlFor="reset-identifier">Username or email address</FieldLabel>
        <input
          id="reset-identifier"
          name="identifier"
          autoComplete="username"
          required
          placeholder="user@example.com"
          className={compactInputClass}
        />
      </div>
      <FormFeedback pending={pending} pendingText="Checking the account…" state={state} />
      <button type="submit" className={compactButtonClass} disabled={pending} aria-busy={pending}>
        Get New Password
      </button>
    </form>
  );
}

export function ResetCompleteForm({
  token,
  action,
}: {
  token: string;
  action: (state: FormState, formData: FormData) => Promise<FormState>;
}) {
  const [state, formAction, pending] = useActionState(action, idleForm);
  return (
    <form action={formAction} className="grid min-w-0 gap-6">
      <input type="hidden" name="token" value={token} />
      <div className="grid gap-1.5">
        <FieldLabel htmlFor="new-password">New password</FieldLabel>
        <PasswordControl id="new-password" name="password" autoComplete="new-password" />
      </div>
      <p className="text-xs font-light leading-4 text-[#d5c4af] [font-family:var(--font-auth-libre),ui-sans-serif,sans-serif]">Use at least 8 characters.</p>
      <FormFeedback pending={pending} pendingText="Updating the password…" state={state} />
      {state.status === "success" ? (
        <a href="/my-account" className="text-center text-sm font-light text-[#ce9143] underline [font-family:var(--font-sora),ui-sans-serif,sans-serif]">
          Back to Login
        </a>
      ) : (
        <button type="submit" className={compactButtonClass} disabled={pending} aria-busy={pending}>
          Update password
        </button>
      )}
    </form>
  );
}
