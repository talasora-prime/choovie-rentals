"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { Notice } from "@/components/ui";
import { FormMessage, SubmitButton } from "./fields";
import type { FormAction } from "./form-state";
import { useForm } from "./useForm";

/** In the pause and cancel dialogs: order 1 waits for order 2. What happens to it, and the way to have it sent alone. */
export function WaitingOrder({ box, asked, action, children }: { box: { id: string; number: number }; asked: boolean; action: FormAction; children: ReactNode }) {
  const { form, state, busy } = useForm(action);
  const answer = useRef<HTMLParagraphElement>(null);
  const sent = state.status === "done";
  // The button is gone then, so the focus goes to what replaced it.
  useEffect(() => { if (sent) answer.current?.focus(); }, [sent]);
  return (
    <Notice tone="warn" title={`Order 1 in box ${box.number} hasn't shipped yet`}>
      <div className="acc-prose">{children}</div>
      {asked || sent ? (
        <p ref={answer} tabIndex={-1}>You asked us to ship order 1. We&apos;ll email you.</p>
      ) : (
        <form {...form} className="acc-form">
          <FormMessage state={state} />
          <input type="hidden" name="boxId" value={box.id} />
          <p>We can also ship it alone. We look at your request and email you. Order 2 then goes into your next box.</p>
          <div><SubmitButton busy={busy} look="secondary">Ask us to ship order 1 alone</SubmitButton></div>
        </form>
      )}
    </Notice>
  );
}
