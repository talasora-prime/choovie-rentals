"use client";

import { useActionState, useEffect, useRef, useState, useTransition, type FormEvent } from "react";
import { bad, idle, type FormAction, type FormState } from "./form-state";

const failed = bad("We couldn't save that. Check your connection and try again.");

// Next's redirect() travels as a thrown value and must keep going.
const isRedirect = (error: unknown) => String((error as { digest?: unknown } | null)?.digest ?? "").startsWith("NEXT_REDIRECT");

async function send(action: FormAction, state: FormState, data: FormData): Promise<FormState> {
  const answer = await action(state, data);
  if (!answer?.clientSecret) return answer;
  const { confirmWithBank } = await import("@/components/commerce/stripe-browser");
  const confirmed = await confirmWithBank(answer.clientSecret);
  return confirmed.ok ? action(state, data) : bad(confirmed.error);
}

/**
 * One way for every account form. Without scripts the browser posts to the action itself. With scripts we send the form
 * ourselves, because React empties a form after its action: here everything typed stays, also when the connection drops.
 * After a refused try the focus is on the first field to fix, or on the message.
 */
export function useForm(action: FormAction, onDone?: (state: FormState) => void) {
  const ref = useRef<HTMLFormElement>(null);
  const [posted, post] = useActionState(action, idle);
  const [sent, setSent] = useState<FormState | null>(null);
  const [busy, start] = useTransition();
  const state = sent ?? posted;

  useEffect(() => {
    if (state.status === "error") {
      const first = ref.current?.querySelector<HTMLElement>('[aria-invalid="true"]') ?? ref.current?.querySelector<HTMLElement>("[data-form-message]");
      first?.focus();
    }
  }, [state]);

  const form = {
    ref,
    action: post,
    noValidate: true,
    onSubmit(event: FormEvent<HTMLFormElement>) {
      event.preventDefault();
      if (busy) return;
      const data = new FormData(event.currentTarget);
      start(async () => {
        const answer = await send(action, state, data).catch((error: unknown) => {
          if (!isRedirect(error)) return failed;
          onDone?.({ status: "done" });
          throw error;
        });
        // A redirect answers nothing: the next page is on its way.
        if (!answer) return onDone?.({ status: "done" });
        start(() => setSent(answer));
        // Not in an effect: the fresh page can arrive in the same moment and take this form away.
        if (answer.status === "done") onDone?.(answer);
      });
    },
  };
  return { form, state, busy, errorOf: (name: string) => state.fields?.[name] };
}
