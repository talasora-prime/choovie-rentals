"use client";

import { TextField, useToast } from "@/components/ui";
import { FormMessage, PasswordField, SubmitButton } from "./fields";
import type { FormAction, FormState } from "./form-state";
import { useForm } from "./useForm";

/** Three small forms, so saving a name never asks for a password. */
export function NameForm({ action, name }: { action: FormAction; name: string }) {
  const { form, state, busy, errorOf } = useForm(action);
  return (
    <form {...form} className="acc-form">
      <FormMessage state={state} />
      <TextField label="Your name" name="displayName" autoComplete="name" defaultValue={name} maxLength={80} error={errorOf("displayName")} />
      <div><SubmitButton busy={busy} look="secondary">Save name</SubmitButton></div>
    </form>
  );
}

export function EmailForm({ action, email }: { action: FormAction; email: string }) {
  const { form, state, busy, errorOf } = useForm(action, clearPasswords);
  function clearPasswords(answer: FormState) {
    if (answer.status !== "done") return;
    for (const field of form.ref.current?.querySelectorAll<HTMLInputElement>('input[name$="assword"]') ?? []) field.value = "";
  }
  return (
    <form {...form} className="acc-form">
      <FormMessage state={state} />
      <TextField label="Email" name="email" type="email" inputMode="email" autoComplete="email" autoCapitalize="none" spellCheck={false} defaultValue={email} error={errorOf("email")} />
      <PasswordField label="Your password" name="currentPassword" autoComplete="current-password" hint="So nobody else can change your email." error={errorOf("currentPassword")} />
      <div><SubmitButton busy={busy} look="secondary">Save email</SubmitButton></div>
    </form>
  );
}

export function PasswordForm({ action, username }: { action: FormAction; username: string }) {
  const toast = useToast();
  const { form, state, busy, errorOf } = useForm(action, (answer) => {
    form.ref.current?.reset();
    toast({ text: answer.message });
  });
  return (
    <form {...form} className="acc-form">
      {state.status === "error" ? <FormMessage state={state} /> : null}
      {/* Password managers save the new password under this name. */}
      <input type="text" name="username" autoComplete="username" value={username} readOnly hidden />
      <PasswordField label="Current password" name="currentPassword" autoComplete="current-password" error={errorOf("currentPassword")} />
      <PasswordField label="New password" name="newPassword" autoComplete="new-password" hint="At least 8 characters. This logs you out on your other devices." error={errorOf("newPassword")} />
      <div><SubmitButton busy={busy} look="secondary">Change password</SubmitButton></div>
    </form>
  );
}
