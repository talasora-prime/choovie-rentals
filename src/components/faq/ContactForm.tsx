"use client";

import { useRef, useState, type FormEvent } from "react";
import { LinkedText } from "@/components/legal/LinkedText";
import { Button } from "@/components/ui/Button";
import { TextArea, TextField } from "@/components/ui/Field";
import { Notice } from "@/components/ui/Notice";
import { HONEYPOT, contactLimits, contactMessages, validateContact, type ContactErrors, type ContactFields, type ContactResult } from "@/lib/contact-fields";
import { SUPPORT_EMAIL } from "@/lib/support";

const FIELDS = ["name", "email", "question"] as const;

function ResultNotice({ result, errors }: { result: ContactResult; errors: ContactErrors }) {
  if (result === "invalid") {
    return <Notice tone="bad" title="Your message was not checked yet">{errors.form ?? "Fill in your name, your email address and your question, then try again."}</Notice>;
  }
  if (result !== "preview") return <Notice tone="bad" title="That didn't work">{contactMessages[result]}</Notice>;
  return (
    <Notice tone="warn" title="Not sent: this is a preview">
      <LinkedText>{`${contactMessages.preview} For a real question, copy it into an email to ${SUPPORT_EMAIL}.`}</LinkedText>
    </Notice>
  );
}

/** `initialResult` comes from ?contact= when the form was sent without JavaScript. */
export function ContactForm({ initialResult = null }: { initialResult?: ContactResult | null }) {
  const [errors, setErrors] = useState<ContactErrors>({});
  const [result, setResult] = useState<ContactResult | null>(initialResult);
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sending.current) return;
    const form = event.currentTarget;
    const fields = Object.fromEntries(new FormData(form)) as ContactFields;
    const parsed = validateContact(fields);
    setResult(null);
    setErrors(parsed.ok ? {} : parsed.errors);
    if (!parsed.ok) {
      const first = FIELDS.find((name) => parsed.errors[name]);
      if (first) form.querySelector<HTMLElement>(`[name="${first}"]`)?.focus();
      return;
    }
    sending.current = true;
    setBusy(true);
    try {
      const response = await fetch("/api/contact", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(fields) });
      const answer = (await response.json()) as { result: ContactResult; errors?: ContactErrors };
      setErrors(answer.errors ?? {});
      setResult(answer.result);
    } catch {
      setResult("failed");
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }

  return (
    <section id="contact" className="faq-ask" aria-labelledby="contact-title">
      <div className="grid gap-3">
        <h2 id="contact-title" className="ui-h2">Ask us</h2>
        <p className="text-soft"><LinkedText>{`For a real question, email ${SUPPORT_EMAIL}. The form below is part of this preview and doesn't send yet.`}</LinkedText></p>
      </div>
      <form className="grid gap-5" action="/api/contact" method="post" onSubmit={submit} noValidate>
        <div className="grid gap-5 sm:grid-cols-2">
          <TextField label="Name" name="name" autoComplete="name" maxLength={contactLimits.name} required error={errors.name} />
          <TextField label="Email" name="email" type="email" autoComplete="email" maxLength={contactLimits.email} required error={errors.email} />
        </div>
        <TextArea label="Question" name="question" rows={5} maxLength={contactLimits.question} required error={errors.question} />
        <div className="faq-trap" aria-hidden="true">
          <label>Leave this empty<input name={HONEYPOT} tabIndex={-1} autoComplete="off" /></label>
        </div>
        <div><Button type="submit" busy={busy}>Send question</Button></div>
        <div role="status">{result ? <ResultNotice result={result} errors={errors} /> : null}</div>
      </form>
    </section>
  );
}
