"use client";

import { useActionState, useRef, useState, type FormEvent } from "react";
import type { FormState } from "@/lib/account/form-state";
import { idleForm } from "@/lib/account/form-state";
import { emailError, requiredPassword } from "@/lib/auth/identifiers";
import { compactButtonClass, compactInputClass, FieldLabel, FieldMessage, FormFeedback, PasswordControl } from "./compact-fields";

export function RegisterForm({
  plan,
  nextPath,
  action,
}: {
  plan: string | null;
  nextPath: string;
  action: (state: FormState, formData: FormData) => Promise<FormState>;
}) {
  const actionRef = useRef(action);
  actionRef.current = action;
  const lock = useRef(false);
  const stableAction = useRef(async (state: FormState, formData: FormData) => {
    if (lock.current) return state;
    lock.current = true;
    try {
      return await actionRef.current(state, formData);
    } finally {
      lock.current = false;
    }
  }).current;
  const [state, formAction, pending] = useActionState(stableAction, idleForm);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [localEmail, setLocalEmail] = useState("");
  const [localPassword, setLocalPassword] = useState("");
  const emailMessage = localEmail || state.fields?.email;
  const passwordMessage = localPassword || state.fields?.password;

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    const nextEmail = emailError(email) ?? "";
    const nextPassword = requiredPassword(password) ?? "";
    setLocalEmail(nextEmail);
    setLocalPassword(nextPassword);
    if (nextEmail || nextPassword) event.preventDefault();
  }

  return (
    <form action={formAction} noValidate onSubmit={onSubmit} className="grid min-w-0 gap-6">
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
          value={email}
          onChange={(event) => {
            setEmail(event.target.value);
            setLocalEmail("");
          }}
          aria-invalid={emailMessage ? true : undefined}
          aria-describedby={emailMessage ? "register-email-error" : undefined}
          className={compactInputClass}
        />
        <FieldMessage id="register-email-error" message={emailMessage} />
      </div>
      <div className="grid gap-1.5">
        <FieldLabel htmlFor="register-password">Password</FieldLabel>
        <PasswordControl
          id="register-password"
          name="password"
          autoComplete="new-password"
          value={password}
          onChange={(value) => {
            setPassword(value);
            setLocalPassword("");
          }}
          invalid={Boolean(passwordMessage)}
          describedBy={passwordMessage ? "register-password-error" : undefined}
        />
        <FieldMessage id="register-password-error" message={passwordMessage} />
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
