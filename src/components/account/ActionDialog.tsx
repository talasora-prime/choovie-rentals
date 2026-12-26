"use client";

import { useState, type ReactNode } from "react";
import { Button, Dialog, useToast, type ButtonLook } from "@/components/ui";
import { FormMessage, SubmitButton } from "./fields";
import type { FormAction } from "./form-state";
import { useForm } from "./useForm";

type Props = {
  /** The button on the page. */
  label: string;
  look?: ButtonLook;
  size?: "md" | "sm";
  title: string;
  /** What happens and when, before anything is confirmed. */
  children: ReactNode;
  action: FormAction;
  /** Values the form sends along, such as the box. */
  values?: Record<string, string>;
  confirm: string;
  confirmLook?: "primary" | "danger";
  close?: string;
};

/** A change that is confirmed first. When it is done the dialog closes and a message says what changed. */
export function ActionDialog({ label, look, size, title, children, close = "Not now", ...form }: Props) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button look={look} size={size} onClick={() => setOpen(true)}>{label}</Button>
      <Dialog open={open} onClose={() => setOpen(false)} title={title}>
        <ConfirmForm {...form} close={close} onClose={() => setOpen(false)}>{children}</ConfirmForm>
      </Dialog>
    </>
  );
}

/** Lives only while the dialog is open, so an old error is gone the next time. */
function ConfirmForm({ action, values = {}, confirm, confirmLook = "primary", close, onClose, children }: Pick<Props, "action" | "values" | "confirm" | "confirmLook" | "close" | "children"> & { onClose: () => void }) {
  const toast = useToast();
  const { form, state, busy } = useForm(action, (answer) => {
    onClose();
    if (answer.message) toast({ text: answer.message });
  });
  return (
    <form {...form} className="acc-form">
      <FormMessage state={state} />
      <div className="acc-prose">{children}</div>
      {Object.entries(values).map(([name, value]) => <input key={name} type="hidden" name={name} value={value} />)}
      <div className="acc-buttons">
        <SubmitButton busy={busy} look={confirmLook}>{confirm}</SubmitButton>
        <Button look="quiet" onClick={onClose}>{close}</Button>
      </div>
    </form>
  );
}
