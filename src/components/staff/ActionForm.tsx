"use client";

import { useActionState, useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { Button, type ButtonLook } from "@/components/ui/Button";
import type { FormAnswer } from "@/lib/staff/form";
import { AnswerLinkText } from "./AnswerLink";
import { CopyText } from "./CopyText";
import { useLastWord } from "./useLastWord";

type Action = (state: FormAnswer, form: FormData) => Promise<FormAnswer>;

/**
 * A form for one staff action: button, waiting state and the answer below it. `values` are hidden fields.
 * `confirm` asks a second time inside the page before something that cannot be undone.
 */
export function ActionForm({ action, values = {}, button, look = "secondary", size = "sm", row = false, confirm, clear = true, once = false, id, children }: {
  action: Action; /** For fields outside of the form that belong to it. */ id?: string; values?: Record<string, string>; button: string; look?: ButtonLook; size?: "md" | "sm"; row?: boolean; confirm?: string;
  /** Empty the fields after a success. */ clear?: boolean; /** After a success only the answer stays. */ once?: boolean; children?: ReactNode;
}) {
  const [posted, post] = useActionState(action, null);
  const [sent, setSent] = useState<FormAnswer>(null);
  const [busy, start] = useTransition();
  const answer = sent ?? posted;
  const lastWord = useLastWord();
  const [asking, setAsking] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const shown = useRef(answer);
  useEffect(() => {
    if (shown.current === answer) return;
    shown.current = answer;
    setAsking(false);
    if (answer?.ok && clear) form.current?.reset();
  }, [answer, clear]);
  // The question and its buttons are gone: back to the button that asked it.
  const asked = useRef(false);
  useEffect(() => {
    if (asked.current && !asking && document.activeElement === document.body) form.current?.querySelector<HTMLElement>('button[type="submit"]')?.focus();
    asked.current = asking;
  }, [asking]);
  return (
    <form
      id={id}
      ref={form}
      className="st-stack"
      action={post}
      onSubmit={(event) => {
        // Sent by hand, because a form action empties the fields also when the answer is no.
        event.preventDefault();
        if (busy) return;
        if (confirm && !asking) return setAsking(true);
        const data = new FormData(event.currentTarget);
        start(async () => {
          const next = await action(answer, data);
          lastWord(next);
          start(() => setSent(next));
        });
      }}
    >
      {Object.entries(values).map(([name, value]) => <input key={name} type="hidden" name={name} value={value} />)}
      <div className={row ? "st-row" : "st-stack"} hidden={once && answer?.ok}>
        {children}
        {asking ? (
          <div className="st-stack">
            <p role="alert">{confirm}</p>
            <div className="st-row">
              <Button type="submit" look="danger" size={size} busy={busy} autoFocus>Yes, {button.charAt(0).toLowerCase() + button.slice(1)}</Button>
              <Button look="quiet" size={size} onClick={() => setAsking(false)}>No</Button>
            </div>
          </div>
        ) : (
          <div><Button type="submit" look={look} size={size} busy={busy}>{button}</Button></div>
        )}
      </div>
      <div role="status">
        {answer && !busy ? (
          <p className="st-answer" data-ok={answer.ok}>
            {answer.message} {answer.link ? <AnswerLinkText link={answer.link} /> : null}
          </p>
        ) : null}
        {answer?.copy && !busy ? <CopyText text={answer.copy} /> : null}
      </div>
    </form>
  );
}
