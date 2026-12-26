"use client";

import { useState, useTransition, type FormEvent, type ReactNode } from "react";
import { Button, type ButtonLook } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { useToast } from "@/components/ui/Toast";
import type { UndoAnswer } from "@/lib/staff/form";
import { AnswerLinkText } from "../AnswerLink";

type Action = (state: UndoAnswer, form: FormData) => Promise<UndoAnswer>;
const NO_ANSWER = { ok: false, message: "We couldn't save that. Check the connection, load the page again and look before you repeat it." };

function toForm(values: Record<string, string>): FormData {
  const form = new FormData();
  for (const [name, value] of Object.entries(values)) form.set(name, value);
  return form;
}

/** Sends a form to a staff action. A success shows a message at the bottom, with Undo when the server says that is still honest. */
function useStaffAction(action: Action, undoAction?: Action) {
  const toast = useToast();
  const [busy, start] = useTransition();
  const send = (run: Action, form: FormData, done: (answer: NonNullable<UndoAnswer>) => void) =>
    start(async () => done((await run(null, form).catch(() => NO_ANSWER)) ?? NO_ANSWER));
  const say = (answer: NonNullable<UndoAnswer>) => {
    const { undo, link } = answer;
    toast({
      text: answer.message,
      tone: answer.ok ? "plain" : "bad",
      ...(undo && undoAction ? { action: { label: "Undo", run: () => send(undoAction, toForm(undo), (last) => say({ ...last, undo: undefined })) } } : link?.newTab ? { action: { label: link.label, run: () => window.open(link.href, "_blank") } } : {}),
    });
  };
  return { busy, say, send: (form: FormData, done: (answer: NonNullable<UndoAnswer>) => void) => send(action, form, done) };
}

/** One click, for changes that can be undone. */
export function QuickAction({ action, undoAction, values, button, look = "secondary" }: { action: Action; undoAction?: Action; values: Record<string, string>; button: string; look?: ButtonLook }) {
  const { busy, say, send } = useStaffAction(action, undoAction);
  return <Button size="sm" look={look} busy={busy} onClick={() => send(toForm(values), say)}>{button}</Button>;
}

/**
 * A button that opens a dialog with fields or an explanation first. A "no" stays in the dialog with everything that was typed.
 * `name` tells apart buttons that look the same, such as "Change" in every row.
 */
export function DialogAction({ action, undoAction, values = {}, button, name, title, submit, look = "secondary", submitLook = "primary", children }: {
  action: Action; undoAction?: Action; values?: Record<string, string>; button: string; name?: string; title: string; submit: string; look?: ButtonLook; submitLook?: ButtonLook; children: ReactNode;
}) {
  const { busy, say, send } = useStaffAction(action, undoAction);
  const [open, setOpen] = useState(false);
  const [problem, setProblem] = useState<UndoAnswer>(null);
  const close = () => {
    setOpen(false);
    setProblem(null);
  };
  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    for (const [key, value] of Object.entries(values)) form.set(key, value);
    send(form, (answer) => {
      if (!answer.ok) return setProblem(answer);
      close();
      say(answer);
    });
  };
  return (
    <span>
      <Button size="sm" look={look} onClick={() => setOpen(true)} aria-haspopup="dialog">
        {button}{name ? <span className="sr-only"> {name}</span> : null}
      </Button>
      <Dialog open={open} onClose={close} title={title}>
        <form className="st-stack" onSubmit={onSubmit}>
          {children}
          <div role="alert">{problem ? <p className="st-answer" data-ok="false">{problem.message} {problem.link ? <AnswerLinkText link={problem.link} /> : null}</p> : null}</div>
          <div className="st-row">
            <Button type="submit" look={submitLook} busy={busy}>{submit}</Button>
            <Button look="quiet" onClick={close}>Cancel</Button>
          </div>
        </form>
      </Dialog>
    </span>
  );
}
