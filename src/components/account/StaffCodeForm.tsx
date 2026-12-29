"use client";

import { TextField } from "@/components/ui";
import { FormMessage, SubmitButton } from "./fields";
import type { FormAction } from "./form-state";
import { useForm } from "./useForm";

export function StaffCodeForm({ action, next }: { action: FormAction; next: string }) {
  const { form, state, busy, errorOf } = useForm(action);
  return (
    <form {...form} className="acc-form">
      <FormMessage state={state} />
      <input type="hidden" name="next" value={next} />
      <TextField label="Code" name="code" autoComplete="one-time-code" autoCapitalize="characters" spellCheck={false} maxLength={20} enterKeyHint="go" error={errorOf("code")} autoFocus />
      <div><SubmitButton busy={busy}>Open the staff area</SubmitButton></div>
    </form>
  );
}
