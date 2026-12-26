"use client";

import { ButtonLink, SelectField, TextField } from "@/components/ui";
import type { AddressKind, AddressRecord } from "@/lib/account/addresses";
import { US_STATES } from "@/lib/account/states";
import { FormMessage, SubmitButton } from "./fields";
import type { FormAction } from "./form-state";
import { useForm } from "./useForm";

export const ADDRESS_WORDS = {
  shipping: { title: "Shipping address", use: "Your boxes go here." },
  billing: { title: "Billing address", use: "This goes with your card." },
} satisfies Record<AddressKind, { title: string; use: string }>;

export function AddressLines({ address }: { address: AddressRecord }) {
  return (
    <address className="acc-address">
      <strong>{address.fullName}</strong>
      <span>{address.line1}</span>
      {address.line2 ? <span>{address.line2}</span> : null}
      <span>{address.city}, {address.region} {address.postalCode}</span>
      {address.phone ? <span>{address.phone}</span> : null}
    </address>
  );
}

/** "Use my shipping address", for the other kind that is still empty. */
export function CopyAddressForm({ action, from, to }: { action: FormAction; from: AddressKind; to: AddressKind }) {
  const { form, state, busy } = useForm(action);
  return (
    <form {...form} className="acc-form">
      <FormMessage state={state} />
      <input type="hidden" name="kind" value={to} />
      <SubmitButton busy={busy} look="secondary">{`Use my ${from} address`}</SubmitButton>
    </form>
  );
}

export function AddressForm({ kind, address, name, action }: { kind: AddressKind; address: AddressRecord | null; /** The member's own name, for an empty form. */ name: string; action: FormAction }) {
  const { form, state, busy, errorOf } = useForm(action);
  const known = US_STATES.some(([code]) => code === address?.region);
  return (
    <form {...form} className="acc-form acc-form-wide">
      <FormMessage state={state} />
      <input type="hidden" name="kind" value={kind} />
      <input type="hidden" name="country" value="US" />
      <TextField label="Full name" name="fullName" autoComplete={`${kind} name`} defaultValue={address?.fullName ?? name} maxLength={120} error={errorOf("fullName")} />
      <TextField label="Street address" name="line1" autoComplete={`${kind} address-line1`} defaultValue={address?.line1} maxLength={120} error={errorOf("line1")} />
      <TextField label="Apartment, suite or unit (optional)" name="line2" autoComplete={`${kind} address-line2`} defaultValue={address?.line2 ?? ""} maxLength={120} error={errorOf("line2")} />
      <TextField label="City" name="city" autoComplete={`${kind} address-level2`} defaultValue={address?.city} maxLength={120} error={errorOf("city")} />
      <div className="acc-pair">
        <SelectField label="State" name="region" autoComplete={`${kind} address-level1`} defaultValue={address?.region ?? ""} error={errorOf("region")}>
          <option value="" disabled>Choose a state</option>
          {address && !known ? <option value={address.region}>{address.region}</option> : null}
          {US_STATES.map(([code, label]) => <option key={code} value={code}>{label}</option>)}
        </SelectField>
        <TextField label="ZIP code" name="postalCode" inputMode="numeric" autoComplete={`${kind} postal-code`} defaultValue={address?.postalCode} maxLength={10} error={errorOf("postalCode")} />
      </div>
      <TextField label="Phone (optional)" name="phone" type="tel" autoComplete={`${kind} tel`} hint="Only for questions about a delivery." defaultValue={address?.phone ?? ""} maxLength={40} error={errorOf("phone")} />
      <div className="acc-buttons">
        <SubmitButton busy={busy}>Save address</SubmitButton>
        <ButtonLink href="/my-account/addresses" look="quiet">Go back</ButtonLink>
      </div>
    </form>
  );
}
