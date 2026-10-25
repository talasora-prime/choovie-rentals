"use client";

import type { ReactNode } from "react";
import { useEffect, useRef, useState } from "react";
import type { FormState } from "@/lib/account/form-state";

export const compactLabelClass =
  "text-[12px] font-semibold leading-4 text-[#e0e1f4] [font-family:var(--font-sora),ui-sans-serif,sans-serif]";

export const compactInputClass =
  "h-[42px] w-full min-w-0 rounded-lg border border-[#272937] bg-[#1c1f2c] px-3.5 text-sm text-white outline-none transition-[border-color,box-shadow] duration-200 ease-out placeholder:font-light placeholder:text-[#9e8e7c] placeholder:[font-family:var(--font-libre),ui-sans-serif,sans-serif] focus-visible:border-[#ce9143] focus-visible:shadow-[0_0_0_3px_rgba(206,145,67,0.28)] motion-reduce:transition-none";

export const compactButtonClass =
  "inline-flex h-11 w-full items-center justify-center rounded-lg bg-[#f5b041] text-sm font-semibold text-[#694500] shadow-[0px_4px_6px_-1px_rgba(0,0,0,0.1),0px_2px_4px_-2px_rgba(0,0,0,0.1)] transition-[transform,background-color,box-shadow] duration-200 ease-out hover:bg-[#feba55] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#ce9143] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-70 motion-reduce:transform-none motion-reduce:transition-none [font-family:var(--font-sora),ui-sans-serif,sans-serif]";

const eyePath =
  "M8.25 9C9.1875 9 9.98438 8.67188 10.6406 8.01562C11.2969 7.35938 11.625 6.5625 11.625 5.625C11.625 4.6875 11.2969 3.89062 10.6406 3.23438C9.98438 2.57812 9.1875 2.25 8.25 2.25C7.3125 2.25 6.51562 2.57812 5.85938 3.23438C5.20312 3.89062 4.875 4.6875 4.875 5.625C4.875 6.5625 5.20312 7.35938 5.85938 8.01562C6.51562 8.67188 7.3125 9 8.25 9M8.25 7.65C7.6875 7.65 7.20938 7.45312 6.81563 7.05937C6.42188 6.66562 6.225 6.1875 6.225 5.625C6.225 5.0625 6.42188 4.58438 6.81563 4.19063C7.20938 3.79688 7.6875 3.6 8.25 3.6C8.8125 3.6 9.29062 3.79688 9.68437 4.19063C10.0781 4.58438 10.275 5.0625 10.275 5.625C10.275 6.1875 10.0781 6.66562 9.68437 7.05937C9.29062 7.45312 8.8125 7.65 8.25 7.65M8.25 11.25C6.425 11.25 4.7625 10.7406 3.2625 9.72188C1.7625 8.70312 0.675 7.3375 0 5.625C0.675 3.9125 1.7625 2.54688 3.2625 1.52813C4.7625 0.509375 6.425 0 8.25 0C10.075 0 11.7375 0.509375 13.2375 1.52813C14.7375 2.54688 15.825 3.9125 16.5 5.625C15.825 7.3375 14.7375 8.70312 13.2375 9.72188C11.7375 10.7406 10.075 11.25 8.25 11.25M8.25 9.75C9.6625 9.75 10.9594 9.37812 12.1406 8.63437C13.3219 7.89062 14.225 6.8875 14.85 5.625C14.225 4.3625 13.3219 3.35938 12.1406 2.61562C10.9594 1.87187 9.6625 1.5 8.25 1.5C6.8375 1.5 5.54063 1.87187 4.35938 2.61562C3.17812 3.35938 2.275 4.3625 1.65 5.625C2.275 6.8875 3.17812 7.89062 4.35938 8.63437C5.54063 9.37812 6.8375 9.75 8.25 9.75";

export function FieldLabel({ htmlFor, children }: { htmlFor: string; children: ReactNode }) {
  return (
    <div className="flex items-baseline gap-1">
      <label htmlFor={htmlFor} className={compactLabelClass}>
        {children}
      </label>
      <span aria-hidden="true" className="text-[12px] font-semibold leading-4 text-[#c50d0d]">
        *
      </span>
    </div>
  );
}

export function FieldMessage({ id, message }: { id: string; message?: string }) {
  if (!message) return null;
  return (
    <p id={id} role="alert" className="text-xs text-[#feba55]">
      {message}
    </p>
  );
}

export function PasswordControl({
  id,
  name,
  autoComplete,
  placeholder = "••••••••••••",
  value,
  onChange,
  invalid,
  describedBy,
}: {
  id: string;
  name: string;
  autoComplete: string;
  placeholder?: string;
  value?: string;
  onChange?: (value: string) => void;
  invalid?: boolean;
  describedBy?: string;
}) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="relative">
      <input
        id={id}
        name={name}
        type={visible ? "text" : "password"}
        autoComplete={autoComplete}
        required
        minLength={8}
        placeholder={placeholder}
        value={value}
        onChange={onChange ? (event) => onChange(event.target.value) : undefined}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        className={`${compactInputClass} pr-10 font-normal placeholder:font-normal placeholder:[font-family:var(--font-inter),ui-sans-serif,sans-serif]`}
      />
      <button
        type="button"
        className="absolute inset-y-0 right-3 inline-flex items-center rounded-sm transition-opacity duration-200 ease-out hover:opacity-80 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#ce9143] motion-reduce:transition-none"
        aria-pressed={visible}
        aria-label={visible ? "Hide password" : "Show password"}
        onClick={() => setVisible((value) => !value)}
      >
        <svg width="16.5" height="11.25" viewBox="0 0 16.5 11.25" aria-hidden="true" className="shrink-0">
          <path fill="#9E8E7C" d={eyePath} />
          {visible ? <path d="M1 10.4 L15.5 0.8" stroke="#9E8E7C" strokeWidth="1.2" /> : null}
        </svg>
      </button>
    </div>
  );
}

export function FormFeedback({ pending, pendingText, state }: { pending: boolean; pendingText: string; state: FormState }) {
  const alertRef = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (state.status === "error") alertRef.current?.focus();
  }, [state]);
  return (
    <>
      {pending ? (
        <p role="status" className="text-xs text-[#d5c4af]">
          {pendingText}
        </p>
      ) : null}
      {state.message ? (
        <p
          ref={state.status === "error" ? alertRef : undefined}
          role={state.status === "error" ? "alert" : "status"}
          tabIndex={state.status === "error" ? -1 : undefined}
          className="text-xs text-[#feba55] outline-none"
        >
          {state.status === "error" ? `Error: ${state.message}` : state.message}
        </p>
      ) : null}
    </>
  );
}
