"use client";

import { useCallback, useEffect, useRef } from "react";
import { useToast } from "@/components/ui/Toast";
import { catchFocus } from "@/components/ui/focus";
import type { AnswerLink } from "@/lib/staff/form";
import { AnswerLinkText } from "./AnswerLink";

type Answer = { ok: boolean; message: string; link?: AnswerLink };

/**
 * Many staff forms go away with the step they finish, and their answer goes with them. Hand every answer to this: when the form
 * is gone, or goes within two seconds, the answer comes up as a message and the focus goes to the next step of the box.
 */
export function useLastWord(): (answer: Answer | null) => void {
  const toast = useToast();
  const here = useRef(true);
  const last = useRef<(Answer & { at: number }) | null>(null);
  const say = useCallback((answer: Answer) => {
    toast({ text: answer.link ? <>{answer.message} <AnswerLinkText link={answer.link} /></> : answer.message, tone: answer.ok ? "plain" : "bad" });
    catchFocus(".st-step :is(a, button, summary, input:not([type=hidden], [type=radio]))");
  }, [toast]);
  useEffect(() => {
    here.current = true;
    return () => {
      here.current = false;
      if (last.current && Date.now() - last.current.at < 2000) say(last.current);
    };
  }, [say]);
  return useCallback((answer) => {
    if (!answer) return;
    if (here.current) last.current = { ...answer, at: Date.now() };
    else say(answer);
  }, [say]);
}
