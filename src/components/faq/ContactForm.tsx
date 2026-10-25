"use client";

import { useRef, useState, type FormEvent, type ReactNode } from "react";
import {
  contactManualAddress,
  contactSentDetail,
  failedMessage,
  unavailableMessage,
  validateContact,
  type ContactErrors,
  type ContactFields,
} from "@/lib/contact-fields";

type Status = "idle" | "sending" | "sent" | "error";

const empty: ContactFields = { name: "", email: "", question: "" };

const fieldClass =
  "w-full rounded-lg border border-line bg-transparent px-4 text-base text-white outline-none placeholder:text-muted focus-visible:border-gold";

export function ContactForm() {
  const [fields, setFields] = useState<ContactFields>(empty);
  const [errors, setErrors] = useState<ContactErrors>({});
  const [status, setStatus] = useState<Status>("idle");
  const [message, setMessage] = useState("");

  function update(key: keyof ContactFields, value: string) {
    setFields((current) => ({ ...current, [key]: value }));
  }

  const sending = useRef(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sending.current || status === "sent") return;

    const parsed = validateContact(fields);
    if (!parsed.ok) {
      setErrors(parsed.errors);
      setStatus("idle");
      const first = (["name", "email", "question"] as const).find((key) => parsed.errors[key]);
      if (first) document.getElementById(`contact-${first}`)?.focus();
      return;
    }

    setErrors({});
    sending.current = true;
    setStatus("sending");
    setMessage("Sending your question.");
    try {
      const response = await fetch("/api/contact", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(fields),
      });
      const body = (await response.json().catch(() => null)) as { ok?: boolean; message?: string; errors?: ContactErrors } | null;
      if (response.ok && body?.ok) {
        setStatus("sent");
        setMessage(contactSentDetail);
        return;
      }
      if (body?.errors) setErrors(body.errors);
      setStatus("error");
      setMessage(body?.message || body?.errors?.form || unavailableMessage);
    } catch {
      setStatus("error");
      setMessage(failedMessage);
    } finally {
      sending.current = false;
    }
  }

  const busy = status === "sending";
  const errorBanner = status === "error" ? (
    <div className="rounded-lg border border-[#ce4345] bg-[#2a0c14] px-4 py-4 sm:px-5" role="alert">
      <p className="font-heading text-lg font-bold text-white">Unable to send</p>
      <p className="mt-1 text-[17px] font-light leading-6 text-[#ce4345]">{message}</p>
      <a className="mt-2 inline-block text-sm font-semibold text-white underline" href={`mailto:${contactManualAddress}`}>
        {contactManualAddress}
      </a>
    </div>
  ) : null;

  return (
    <section id="ask-choovie" className="scroll-mt-24 border-t border-line pt-10" aria-labelledby="ask-choovie-heading">
      {errorBanner}
      <h2 id="ask-choovie-heading" className={`text-[22px] font-semibold leading-[30px] ${status === "error" ? "mt-6" : ""}`}>
        Ask Choovie
      </h2>
      <p className="mt-4 text-base leading-[26px] text-muted">Can’t find the answer? Send us your question.</p>
      <form className="mt-6 grid gap-6" onSubmit={onSubmit} noValidate>
        <div className="grid gap-6 sm:grid-cols-2">
          <Field label="Name" error={errors.name}>
            <input
              id="contact-name"
              name="name"
              autoComplete="name"
              placeholder="Your name"
              value={fields.name}
              onChange={(event) => update("name", event.target.value)}
              aria-invalid={errors.name ? true : undefined}
              aria-describedby={errors.name ? "contact-name-error" : undefined}
              className={`${fieldClass} h-[52px]`}
            />
          </Field>
          <Field label="Email" error={errors.email}>
            <input
              id="contact-email"
              name="email"
              type="email"
              autoComplete="email"
              placeholder="Your email address"
              value={fields.email}
              onChange={(event) => update("email", event.target.value)}
              aria-invalid={errors.email ? true : undefined}
              aria-describedby={errors.email ? "contact-email-error" : undefined}
              className={`${fieldClass} h-[52px]`}
            />
          </Field>
        </div>
        <Field label="Question" error={errors.question}>
          <textarea
            id="contact-question"
            name="question"
            placeholder="How can we help?"
            value={fields.question}
            onChange={(event) => update("question", event.target.value)}
            aria-invalid={errors.question ? true : undefined}
            aria-describedby={errors.question ? "contact-question-error" : undefined}
            className={`${fieldClass} h-32 py-4`}
          />
        </Field>
        {status === "sent" ? (
          <div className="flex items-center gap-4 rounded-lg border border-line bg-navy px-4 py-4 sm:px-5">
            <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-gold text-black" aria-hidden="true">
              <CheckIcon />
            </span>
            <div>
              <p className="font-heading text-lg font-bold">Message sent</p>
              <p className="mt-1 text-base text-muted">{contactSentDetail}</p>
            </div>
          </div>
        ) : null}
        <div>
          <button
            type="submit"
            className={
              status === "sent"
                ? "inline-flex h-[42px] items-center gap-2 rounded-[var(--radius-btn)] border border-gold bg-[#001407]/60 px-5 text-base font-medium text-[#0faa48]"
                : "btn h-[42px] justify-center px-6 text-base disabled:cursor-not-allowed disabled:opacity-80"
            }
            disabled={busy || status === "sent"}
            aria-busy={busy || undefined}
          >
            {busy ? <Spinner /> : status === "error" ? <RetryIcon /> : status === "sent" ? <CheckIcon /> : null}
            <span>{busy ? "Sending..." : status === "error" ? "Try again" : status === "sent" ? "Sent" : "Send"}</span>
          </button>
        </div>
        <p className="sr-only" aria-live="polite">
          {status === "sending" || status === "sent" ? message : ""}
        </p>
      </form>
    </section>
  );
}

function Field({ label, error, children }: { label: string; error?: string; children: ReactNode }) {
  const errorId = `contact-${label.toLowerCase()}-error`;
  return (
    <label className="grid gap-2 text-sm font-medium" htmlFor={`contact-${label.toLowerCase()}`}>
      {label}
      {children}
      {error ? (
        <span id={errorId} className="text-sm font-normal text-[#ce4345]">
          {error}
        </span>
      ) : null}
    </label>
  );
}

function Spinner() {
  return (
    <span
      aria-hidden="true"
      className="size-3.5 animate-spin rounded-full border-2 border-black/30 border-t-black motion-reduce:animate-none"
    />
  );
}

function CheckIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="size-4">
      <path d="M5 12.5 10 17l9-10" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function RetryIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="size-3.5">
      <path d="M20 12a8 8 0 1 1-2.3-5.6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      <path d="M20 4v5h-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
