"use client";

import { useEffect, useRef, type FormEvent } from "react";
import type { FormState } from "@/lib/account/form-state";

/** Keeps ordinary typed values when a server action returns an error and React resets the form. */
export function useRetainOnError(state: FormState) {
  const formRef = useRef<HTMLFormElement>(null);
  const values = useRef<Map<string, string>>(new Map());

  function capture(event: FormEvent<HTMLFormElement>) {
    const next = new Map<string, string>();
    for (const element of Array.from(event.currentTarget.elements)) {
      if (element instanceof HTMLInputElement) {
        if (!element.name || element.type === "hidden" || element.type === "checkbox" || element.type === "radio" || element.type === "file") continue;
        next.set(element.name, element.value);
      } else if ((element instanceof HTMLTextAreaElement || element instanceof HTMLSelectElement) && element.name) {
        next.set(element.name, element.value);
      }
    }
    values.current = next;
  }

  useEffect(() => {
    const form = formRef.current;
    if (state.status !== "error" || !form) return;
    for (const [name, value] of values.current) {
      const element = form.elements.namedItem(name);
      if (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement || element instanceof HTMLSelectElement) {
        element.value = value;
      }
    }
  }, [state]);

  return { formRef, capture };
}
