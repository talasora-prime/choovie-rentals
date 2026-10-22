"use client";

import { useActionState } from "react";
import type { FormState } from "@/lib/account/form-state";
import { idleForm } from "@/lib/account/form-state";
import { compactButtonClass, compactInputClass, FieldLabel, FormFeedback, PasswordControl } from "./compact-fields";

export function RegisterForm({
  plan,
  nextPath,
  action,
}: {
  plan: string | null;
  nextPath: string;
  action: (state: FormState, formData: FormData) => Promise<FormState>;
}) {
  const [state, formAction, pending] = useActionState(action, idleForm);
  return (
    <form action={formAction} className="grid min-w-0 gap-6">
      {plan ? <input type="hidden" name="plan" value={plan} /> : null}
      <input type="hidden" name="next" value={nextPath} />
      <div className="grid gap-1.5">
        <FieldLabel htmlFor="register-email">Email address</FieldLabel>
        <input
          id="register-email"
          name="email"
          type="email"
          autoComplete="email"
          required
          placeholder="user@example.com"
          className={compactInputClass}
        />
      </div>
      <div className="grid gap-1.5">
        <FieldLabel htmlFor="register-password">Password</FieldLabel>
        <PasswordControl id="register-password" name="password" autoComplete="new-password" />
      </div>
      <FormFeedback pending={pending} pendingText="Creating your account…" state={state} />
      <button type="submit" className={compactButtonClass} disabled={pending} aria-busy={pending}>
        Create Account
      </button>
      <p className="border-t border-[rgba(39,41,55,0.4)] pt-6 text-center text-[11px] leading-[16.5px] text-[#9e8e7c] [font-family:var(--font-auth-inter),ui-sans-serif,sans-serif]">
        Your personal data supports your account experience. Read the{" "}
        <a href="/privacy-policy" className="text-[#d5c4af] underline">
          Privacy Policy
        </a>{" "}
        for details.
      </p>
    </form>
  );
}
