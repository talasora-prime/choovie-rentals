"use client";

import { useActionState, useRef, useState, type FormEvent } from "react";
import type { FormState } from "@/lib/account/form-state";
import { idleForm } from "@/lib/account/form-state";
import { identifierError, requiredPassword } from "@/lib/auth/identifiers";
import { authHref } from "./auth-links";
import { compactButtonClass, compactInputClass, FieldLabel, FieldMessage, FormFeedback, PasswordControl } from "./compact-fields";

export function LoginForm({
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
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [localIdentifier, setLocalIdentifier] = useState("");
  const [localPassword, setLocalPassword] = useState("");
  const identifierMessage = localIdentifier || state.fields?.identifier;
  const passwordMessage = localPassword || state.fields?.password;

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    const nextIdentifier = identifierError(identifier) ?? "";
    const nextPassword = requiredPassword(password) ?? "";
    setLocalIdentifier(nextIdentifier);
    setLocalPassword(nextPassword);
    if (nextIdentifier || nextPassword) event.preventDefault();
  }

  return (
    <form action={formAction} noValidate onSubmit={onSubmit} className="grid min-w-0 gap-6">
      {plan ? <input type="hidden" name="plan" value={plan} /> : null}
      <input type="hidden" name="next" value={nextPath} />
      <div className="grid gap-1.5">
        <FieldLabel htmlFor="login-identifier">Username or email address</FieldLabel>
        <input
          id="login-identifier"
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
          aria-describedby={identifierMessage ? "login-identifier-error" : undefined}
          className={compactInputClass}
        />
        <FieldMessage id="login-identifier-error" message={identifierMessage} />
      </div>
      <div className="grid gap-1.5">
        <FieldLabel htmlFor="login-password">Password</FieldLabel>
        <PasswordControl
          id="login-password"
          name="password"
          autoComplete="current-password"
          value={password}
          onChange={(value) => {
            setPassword(value);
            setLocalPassword("");
          }}
          invalid={Boolean(passwordMessage)}
          describedBy={passwordMessage ? "login-password-error" : undefined}
        />
        <FieldMessage id="login-password-error" message={passwordMessage} />
      </div>
      <div className="flex items-center justify-between gap-3 text-xs">
        <label htmlFor="login-remember" className="inline-flex items-center gap-2 font-light leading-4 text-[#d5c4af] [font-family:var(--font-libre),ui-sans-serif,sans-serif]">
          <input
            id="login-remember"
            name="remember"
            type="checkbox"
            value="1"
            className="size-4 shrink-0 appearance-none rounded-[2.5px] border-2 border-[#ce9143] bg-transparent transition-[background-color,border-color] duration-200 ease-out checked:border-[#ce9143] checked:bg-[#ce9143] checked:bg-[length:10px_10px] checked:bg-center checked:bg-no-repeat checked:[background-image:url('data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 12 12%22%3E%3Cpath fill=%22none%22 stroke=%22%23694500%22 stroke-width=%222%22 d=%22M2 6.2 4.6 9 10 3%22/%3E%3C/svg%3E')] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#ce9143] motion-reduce:transition-none"
          />
          Remember me
        </label>
        <a href={authHref("/my-account/lost-password", plan, nextPath)} className="font-normal leading-4 text-[#feba55] underline-offset-2 transition-colors duration-200 ease-out hover:text-white hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#ce9143] motion-reduce:transition-none [font-family:var(--font-libre),ui-sans-serif,sans-serif]">
          Forgot password?
        </a>
      </div>
      <FormFeedback pending={pending} pendingText="Signing in…" state={state} />
      <button type="submit" className={compactButtonClass} disabled={pending} aria-busy={pending}>
        Login
      </button>
    </form>
  );
}
