"use client";

import { useActionState, useRef, useState, type FormEvent } from "react";
import type { FormState } from "@/lib/account/form-state";
import { idleForm } from "@/lib/account/form-state";
import { identifierError } from "@/lib/auth/identifiers";
import { compactButtonClass, compactInputClass, FieldLabel, FieldMessage, FormFeedback, PasswordControl } from "./compact-fields";

export function ResetRequestForm({
  action,
}: {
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
  const [identifier, setIdentifier] = useState("");
  const [localIdentifier, setLocalIdentifier] = useState("");
  const identifierMessage = localIdentifier || state.fields?.identifier;

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    const problem = identifierError(identifier) ?? "";
    setLocalIdentifier(problem);
    if (problem) event.preventDefault();
  }

  return (
    <form action={formAction} noValidate onSubmit={onSubmit} className="grid min-w-0 gap-6">
      <div className="grid gap-1.5">
        <FieldLabel htmlFor="reset-identifier">Username or email address</FieldLabel>
        <input
          id="reset-identifier"
          name="identifier"
          autoComplete="username"
          required
          placeholder="user@example.com"
          value={identifier}
          onChange={(event) => {
            setIdentifier(event.target.value);
            setLocalIdentifier("");
          }}
          aria-invalid={identifierMessage ? true : undefined}
          aria-describedby={identifierMessage ? "reset-identifier-error" : undefined}
          className={compactInputClass}
        />
        <FieldMessage id="reset-identifier-error" message={identifierMessage} />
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
