"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { useActionState } from "react";
import type { AddressRecord } from "@/lib/account/addresses";
import type { FormFieldName, FormState } from "@/lib/account/form-state";
import { idleForm } from "@/lib/account/form-state";
import type { SessionMember } from "@/lib/account/member";
import { sensitiveAccountChange } from "@/lib/account/credential-change";
import { emailError, passwordError, usernameError } from "@/lib/auth/identifiers";
import { AccountIcon } from "./account-icon";
import { SavedNotice } from "./saved-notice";
import { useRetainOnError } from "./retain-form";
import { accountFieldClass, accountLabelClass, accountMotionClass, accountPanelClass } from "./ui";

const countries = ["United States", "Canada", "United Kingdom", "Australia"];

function Feedback({ state, pending, pendingText }: { state: FormState; pending: boolean; pendingText: string }) {
  return (
    <>
      {pending ? (
        <p role="status" className="text-sm">
          {pendingText}
        </p>
      ) : null}
      {state.message ? (
        <p role={state.status === "error" ? "alert" : "status"} className="text-sm">
          {state.status === "error" ? `Error: ${state.message}` : state.message}
        </p>
      ) : null}
    </>
  );
}

function splitName(fullName: string) {
  const trimmed = fullName.trim();
  const index = trimmed.lastIndexOf(" ");
  if (index === -1) return { firstName: trimmed, lastName: "" };
  return { firstName: trimmed.slice(0, index), lastName: trimmed.slice(index + 1) };
}

function Field({
  id,
  name,
  label,
  defaultValue,
  placeholder,
  required,
  autoComplete,
  type = "text",
  error,
}: {
  id: string;
  name: string;
  label: string;
  defaultValue?: string;
  placeholder?: string;
  required?: boolean;
  autoComplete?: string;
  type?: string;
  error?: string;
}) {
  return (
    <div className="grid gap-2">
      <label className={accountLabelClass} htmlFor={id}>
        {label}
        <input
          id={id}
          name={name}
          type={type}
          defaultValue={defaultValue}
          placeholder={placeholder}
          required={required}
          autoComplete={autoComplete}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
          className={accountFieldClass}
        />
      </label>
      {error ? (
        <p id={`${id}-error`} role="alert" className="text-xs text-[#c50d0d]">
          {error}
        </p>
      ) : null}
    </div>
  );
}

function PasswordField({
  id,
  name,
  label,
  placeholder,
  autoComplete,
  required,
  error,
  describedBy,
}: {
  id: string;
  name: string;
  label: string;
  placeholder: string;
  autoComplete: string;
  required?: boolean;
  error?: string;
  describedBy?: string;
}) {
  const [visible, setVisible] = useState(false);
  const spoken = label.replace(" *", "").toLowerCase();
  const described = [describedBy, error ? `${id}-error` : null].filter(Boolean).join(" ");
  return (
    <div className={accountLabelClass}>
      <label htmlFor={id}>{label}</label>
      <span className="flex min-w-0 items-center gap-2">
        <input
          id={id}
          name={name}
          type={visible ? "text" : "password"}
          placeholder={placeholder}
          autoComplete={autoComplete}
          required={required}
          minLength={name === "newPassword" ? 8 : undefined}
          aria-invalid={error ? true : undefined}
          aria-describedby={described || undefined}
          className={accountFieldClass}
        />
        <button
          type="button"
          className="grid size-[52px] shrink-0 place-items-center rounded-lg border border-[#302c42] bg-[#07051c]"
          aria-pressed={visible}
          aria-label={visible ? `Hide ${spoken}` : `Show ${spoken}`}
          onClick={() => setVisible((value) => !value)}
        >
          <AccountIcon name="eye" className="size-4" />
        </button>
      </span>
      {error ? (
        <p id={`${id}-error`} role="alert" className="text-xs text-[#c50d0d]">
          {error}
        </p>
      ) : null}
    </div>
  );
}

function FormActions({ pending, pendingText, state, cancelHref }: { pending: boolean; pendingText: string; state: FormState; cancelHref: string }) {
  return (
    <div className="grid gap-4 sm:flex sm:items-center sm:justify-between">
      <p className="flex items-start gap-2 text-xs leading-[18px] text-muted">
        <AccountIcon name="info" className="mt-0.5 size-4 shrink-0" />
        Your changes are only applied when you save.
      </p>
      <div className="grid gap-3">
        <Feedback state={state} pending={pending} pendingText={pendingText} />
        <div className="flex flex-wrap items-center justify-end gap-3">
          <Link href={cancelHref} className={`inline-flex h-11 items-center justify-center rounded-lg border border-white/15 bg-[#03002b] px-6 text-sm font-medium text-white hover:border-[#ce9143] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#ce9143] active:scale-[0.98] ${accountMotionClass}`}>
            Cancel
          </Link>
          <button type="submit" className={`btn h-11 justify-center rounded px-6 hover:brightness-110 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#ce9143] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-70 ${accountMotionClass}`} disabled={pending} aria-busy={pending}>
            Save changes
          </button>
        </div>
      </div>
    </div>
  );
}

export function AddressForm({
  kind,
  address,
  action,
}: {
  kind: "billing" | "shipping";
  address: AddressRecord | null;
  action: (state: FormState, formData: FormData) => Promise<FormState>;
}) {
  const [state, formAction, pending] = useActionState(action, idleForm);
  const { formRef, capture } = useRetainOnError(state);
  const billing = kind === "billing";
  const names = splitName(address?.fullName ?? "");
  const savedCountry = address?.country ?? "United States";
  const countryOptions = countries.includes(savedCountry) ? countries : [savedCountry, ...countries];
  return (
    <form ref={formRef} action={formAction} onSubmit={capture} className="grid min-w-0 gap-6">
      <input type="hidden" name="kind" value={kind} />
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="grid gap-2">
          <h2 className="text-[22px] font-semibold leading-[30px]">{billing ? "Billing Information" : "Shipping Details"}</h2>
          <p className="text-sm font-light leading-[23px] text-muted">
            {billing ? "Manage your address and billing details." : "Manage where your orders and packages are delivered."}
          </p>
        </div>
        <p className="text-xs text-muted">* Required fields</p>
      </div>
      <section className={accountPanelClass}>
        <div className="flex items-center gap-3">
          <AccountIcon name={billing ? "receipt-text" : "package"} className="size-5" />
          <h3 className="text-base font-semibold leading-6">{billing ? "Address Details" : "Delivery Address"}</h3>
        </div>
        <div className="h-px bg-[#302c42]" />
        <div className="grid gap-6 sm:grid-cols-2">
          <Field id={`${kind}-first`} name="firstName" label="First name *" defaultValue={names.firstName} placeholder="Enter your first name" autoComplete="given-name" required />
          <Field id={`${kind}-last`} name="lastName" label="Last name *" defaultValue={names.lastName} placeholder="Enter your last name" autoComplete="family-name" required />
        </div>
        <label className={accountLabelClass} htmlFor={`${kind}-country`}>
          Country / Region *
          <select id={`${kind}-country`} name="country" defaultValue={savedCountry} required className={accountFieldClass}>
            {countryOptions.map((country) => (
              <option key={country} value={country}>
                {country}
              </option>
            ))}
          </select>
        </label>
        <Field id={`${kind}-line1`} name="line1" label="Street Address *" defaultValue={address?.line1 ?? ""} placeholder="House No. and Street Name" autoComplete="address-line1" required />
        <input
          id={`${kind}-line2`}
          name="line2"
          defaultValue={address?.line2 ?? ""}
          placeholder="Apartment, suite, unit, etc. (optional)"
          aria-label="Apartment, suite, unit, etc. (optional)"
          autoComplete="address-line2"
          className={accountFieldClass}
        />
        <div className="grid gap-6 sm:grid-cols-2">
          <Field id={`${kind}-city`} name="city" label="Town / City *" defaultValue={address?.city ?? ""} autoComplete="address-level2" required />
          <Field id={`${kind}-region`} name="region" label="State *" defaultValue={address?.region ?? ""} autoComplete="address-level1" required />
        </div>
        <div className="grid gap-6 sm:grid-cols-2">
          <Field id={`${kind}-postal`} name="postalCode" label="Zip Code *" defaultValue={address?.postalCode ?? ""} autoComplete="postal-code" required />
          <Field id={`${kind}-phone`} name="phone" label="Phone (optional)" defaultValue={address?.phone ?? ""} autoComplete="tel" type="tel" />
        </div>
      </section>
      <FormActions state={state} pending={pending} pendingText="Saving the address…" cancelHref="/my-account/addresses" />
    </form>
  );
}

export function DetailsForm({
  member,
  action,
  notice = null,
}: {
  member: SessionMember;
  action: (state: FormState, formData: FormData) => Promise<FormState>;
  notice?: string | null;
}) {
  const [state, formAction, pending] = useActionState(action, idleForm);
  const { formRef, capture } = useRetainOnError(state);
  const [localFields, setLocalFields] = useState<Partial<Record<FormFieldName, string>>>({});
  const [needsCurrentPassword, setNeedsCurrentPassword] = useState(false);
  const fields = { ...state.fields, ...localFields };

  function readChange(form: HTMLFormElement) {
    const data = new FormData(form);
    const text = (name: string) => (typeof data.get(name) === "string" ? String(data.get(name)) : "");
    return {
      text,
      needsCurrentPassword: sensitiveAccountChange({
        email: text("email"),
        storedEmail: member.email,
        newPassword: text("newPassword"),
        confirmPassword: text("confirmPassword"),
      }),
    };
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    capture(event);
    const { text, needsCurrentPassword: needsCurrent } = readChange(event.currentTarget);
    setNeedsCurrentPassword(needsCurrent);
    const next: Partial<Record<FormFieldName, string>> = {};
    const emailProblem = emailError(text("email"));
    if (emailProblem) next.email = emailProblem;
    const usernameProblem = usernameError(text("username"));
    if (usernameProblem) next.username = usernameProblem;
    const newPassword = text("newPassword");
    const confirm = text("confirmPassword");
    if (newPassword || confirm) {
      if (newPassword !== confirm) next.confirmPassword = "Enter the same new password in both fields.";
      else {
        const passwordProblem = passwordError(newPassword);
        if (passwordProblem) next.newPassword = passwordProblem;
      }
    }
    if (needsCurrent && !text("currentPassword")) next.currentPassword = "Enter your current password.";
    setLocalFields(next);
    if (Object.keys(next).length > 0) event.preventDefault();
  }

  return (
    <form
      ref={formRef}
      action={formAction}
      noValidate
      onSubmit={onSubmit}
      onChange={(event) => setNeedsCurrentPassword(readChange(event.currentTarget).needsCurrentPassword)}
      className="grid min-w-0 gap-6"
    >
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="grid gap-2">
          <h2 className="text-[22px] font-semibold leading-[30px]">Account details</h2>
          <p className="text-sm font-light leading-[23px] text-muted">Manage your personal information and password.</p>
          {notice ? <SavedNotice id="details-saved">{notice}</SavedNotice> : null}
        </div>
        <p className="text-xs text-muted">* Required fields</p>
      </div>
      <section className={accountPanelClass}>
        <div className="flex items-center gap-3">
          <AccountIcon name="user-round" className="size-5" />
          <h3 className="text-base font-semibold leading-6">Personal information</h3>
        </div>
        <div className="h-px bg-[#302c42]" />
        <Field id="details-display" name="displayName" label="Display name" defaultValue={member.name ?? ""} placeholder="Enter your display name" autoComplete="nickname" />
        <p className="-mt-4 text-xs leading-[18px] text-muted">The display name is not your login.</p>
        <Field id="details-username" name="username" label="Username *" defaultValue={member.username} autoComplete="username" required error={fields.username} />
        <Field id="details-email" name="email" label="Email address *" defaultValue={member.email} autoComplete="email" type="email" required error={fields.email} />
      </section>
      <section className={accountPanelClass}>
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <AccountIcon name="lock-gold" className="size-5" />
            <h3 className="text-base font-semibold leading-6">Password change</h3>
          </div>
          <p className="text-xs text-muted">Optional</p>
        </div>
        <div className="h-px bg-[#302c42]" />
        <div className="grid gap-2">
          <p className="text-base leading-[26px]">Want to update your password?</p>
          <p id="details-password-help" className="text-sm font-light leading-[23px] text-muted">
            Leave these fields blank to keep your current password. Enter your current password when you change your email or password.
          </p>
          <p className="flex items-center gap-2 text-xs leading-[18px] text-muted">
            <AccountIcon name="eye" className="size-4" />
            Use the eye icon to show or hide your password.
          </p>
        </div>
        <PasswordField
          id="details-current"
          name="currentPassword"
          label={needsCurrentPassword ? "Current password *" : "Current password"}
          placeholder="Enter current password"
          autoComplete="current-password"
          required={needsCurrentPassword}
          describedBy="details-password-help"
          error={fields.currentPassword}
        />
        <PasswordField id="details-new" name="newPassword" label="New password" placeholder="Enter new password" autoComplete="new-password" error={fields.newPassword} />
        <PasswordField id="details-confirm" name="confirmPassword" label="Confirm new password" placeholder="Re-enter new password" autoComplete="new-password" error={fields.confirmPassword} />
        <p className="text-xs text-muted">Use at least 8 characters for a new password.</p>
      </section>
      <FormActions state={state} pending={pending} pendingText="Saving account details…" cancelHref="/my-account" />
    </form>
  );
}

export function AddPaymentForm({
  action,
  cardReady,
}: {
  action: (state: FormState, formData: FormData) => Promise<FormState>;
  cardReady: boolean;
}) {
  const [state, formAction, pending] = useActionState(action, idleForm);
  return (
    <form action={formAction} className="grid min-w-0 gap-6">
      <div className="grid gap-2">
        <h2 className="text-[22px] font-semibold leading-[30px]">Add payment method</h2>
        <p className="text-sm font-light leading-[23px] text-muted">Add a credit or debit card for future payments.</p>
      </div>
      <section className={accountPanelClass}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <AccountIcon name="payment-card" className="size-5" />
            <h3 className="text-base font-semibold leading-6">Credit / Debit Card</h3>
          </div>
          <p className="text-xs text-muted">Mastercard · Visa · Amex · JCB</p>
        </div>
        <div className="h-px bg-[#302c42]" />
        <p id="card-unavailable" className="text-sm leading-[23px] text-muted">
          {cardReady
            ? "A Stripe test card is collected on checkout. This page does not store a card number."
            : "Saving a card needs Stripe.js on the checkout card. No card was sent."}
        </p>
        <div className="grid gap-6 sm:grid-cols-2">
          <label className={accountLabelClass} htmlFor="card-country">
            Country
            <select id="card-country" name="country" defaultValue="United States" className={`${accountFieldClass} disabled:cursor-not-allowed disabled:opacity-60`} disabled={!cardReady} aria-describedby="card-unavailable">
              {countries.map((country) => (
                <option key={country} value={country}>
                  {country}
                </option>
              ))}
            </select>
          </label>
          <label className={accountLabelClass} htmlFor="card-postal">
            ZIP code
            <input id="card-postal" name="postalCode" autoComplete="postal-code" placeholder="ZIP code" className={`${accountFieldClass} disabled:cursor-not-allowed disabled:opacity-60`} disabled={!cardReady} aria-describedby="card-unavailable" />
          </label>
        </div>
      </section>
      <div className="grid gap-4 sm:flex sm:items-center sm:justify-between">
        <Link href="/my-account/payment-methods" className="inline-flex h-11 items-center text-sm font-medium text-gold">
          Back to payment methods
        </Link>
        <div className="grid justify-items-start gap-3 sm:justify-items-end">
          <Feedback state={state} pending={pending} pendingText="Checking Stripe test mode…" />
          <button type="submit" className="btn h-11 w-full justify-center rounded px-6 sm:w-auto" disabled={pending} aria-busy={pending}>
            Add payment method
          </button>
        </div>
      </div>
    </form>
  );
}
