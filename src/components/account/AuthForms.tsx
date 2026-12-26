"use client";

import Link from "next/link";
import { ButtonLink, Choice, TextField } from "@/components/ui";
import type { FormAction } from "./form-state";
import { FormMessage, PasswordField, SubmitButton } from "./fields";
import { useForm } from "./useForm";

export function LoginForm({ action, next, resetHref }: { action: FormAction; next: string; resetHref: string }) {
  const { form, state, busy, errorOf } = useForm(action);
  return (
    <form {...form} className="acc-form">
      <FormMessage state={state} />
      <TextField label="Email or username" name="identifier" autoComplete="username" autoCapitalize="none" spellCheck={false} enterKeyHint="next" error={errorOf("identifier")} />
      <PasswordField label="Password" name="password" autoComplete="current-password" enterKeyHint="go" error={errorOf("password")} />
      <input type="hidden" name="next" value={next} />
      <div className="acc-split">
        <Choice label="Remember me" name="remember" value="1" />
        <Link prefetch={false} href={resetHref} className="acc-link">Forgot your password?</Link>
      </div>
      <SubmitButton busy={busy} block>Log in</SubmitButton>
    </form>
  );
}

export function RegisterForm({ action, next }: { action: FormAction; next: string }) {
  const { form, state, busy, errorOf } = useForm(action);
  return (
    <form {...form} className="acc-form">
      <FormMessage state={state} />
      <TextField label="Your name (optional)" name="displayName" autoComplete="name" enterKeyHint="next" maxLength={80} error={errorOf("displayName")} />
      <TextField label="Email" name="email" type="email" inputMode="email" autoComplete="email" autoCapitalize="none" spellCheck={false} enterKeyHint="next" hint="Order and return emails go here." error={errorOf("email")} />
      <PasswordField label="Password" name="password" autoComplete="new-password" enterKeyHint="go" hint="At least 8 characters." error={errorOf("password")} />
      <input type="hidden" name="next" value={next} />
      <SubmitButton busy={busy} block>Create account</SubmitButton>
      <p className="acc-small">
        By creating an account you accept the <Link prefetch={false} href="/terms-and-conditions">terms</Link> and the <Link prefetch={false} href="/privacy-policy">privacy policy</Link>.
      </p>
    </form>
  );
}

export function LostPasswordForm({ action, loginHref }: { action: FormAction; loginHref: string }) {
  const { form, state, busy, errorOf } = useForm(action);
  if (state.status === "done") {
    return (
      <div className="acc-form">
        <FormMessage state={state} />
        <ButtonLink href={loginHref} block>Back to log in</ButtonLink>
      </div>
    );
  }
  return (
    <form {...form} className="acc-form">
      <FormMessage state={state} />
      <TextField label="Email or username" name="identifier" autoComplete="username" autoCapitalize="none" spellCheck={false} enterKeyHint="send" error={errorOf("identifier")} />
      <SubmitButton busy={busy} block>Email me a reset link</SubmitButton>
      <Link prefetch={false} href={loginHref} className="acc-link">Back to log in</Link>
    </form>
  );
}

export function NewPasswordForm({ action, token }: { action: FormAction; token: string }) {
  const { form, state, busy, errorOf } = useForm(action);
  return (
    <form {...form} className="acc-form">
      <FormMessage state={state} />
      {state.status === "done" ? (
        <ButtonLink href="/my-account" look="primary" block>Log in</ButtonLink>
      ) : (
        <>
          <input type="hidden" name="token" value={token} />
          <PasswordField label="New password" name="password" autoComplete="new-password" enterKeyHint="go" hint="At least 8 characters." error={errorOf("password")} />
          <SubmitButton busy={busy} block>Save new password</SubmitButton>
        </>
      )}
    </form>
  );
}
