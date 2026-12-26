"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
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
  /** Above the form, for something with its own button. */
  before?: ReactNode;
  action: FormAction;
  /** Values the form sends along, such as the box. */
  values?: Record<string, string>;
  confirm: string;
  confirmLook?: "primary" | "danger";
  close?: string;
};

/** A change that is confirmed first. When it is done the dialog closes and a message says what changed. */
export function ActionDialog({ label, look, size, title, children, before, close = "Not now", ...form }: Props) {
  const [open, setOpen] = useState(false);
  const done = useRef(false);
  // The change often takes its own button away. The focus then goes to the page's heading, where the new state is.
  useEffect(() => () => { if (done.current) requestAnimationFrame(focusHeading); }, []);
  return (
    <>
      <Button look={look} size={size} onClick={() => setOpen(true)}>{label}</Button>
      <Dialog open={open} onClose={() => setOpen(false)} title={title}>
        {before ? <div className="acc-before">{before}</div> : null}
        <ConfirmForm {...form} close={close} onClose={() => setOpen(false)} onDone={() => { done.current = true; }}>{children}</ConfirmForm>
      </Dialog>
    </>
  );
}

function focusHeading() {
  const heading = document.querySelector<HTMLElement>(".acc h1");
  if (!heading || document.activeElement !== document.body) return;
  heading.tabIndex = -1;
  heading.focus();
}

/** Lives only while the dialog is open, so an old error is gone the next time. */
function ConfirmForm({ action, values = {}, confirm, confirmLook = "primary", close, onClose, onDone, children }: Pick<Props, "action" | "values" | "confirm" | "confirmLook" | "close" | "children"> & { onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const { form, state, busy } = useForm(action, (answer) => {
    onDone();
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
