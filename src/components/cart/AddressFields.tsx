"use client";

import { SelectField, TextField } from "@/components/ui";
import type { AddressErrors, AddressKind, AddressRecord } from "@/lib/account/addresses";
import { US_STATES } from "@/lib/account/states";

type Props = { kind: AddressKind; address: AddressRecord | null; name: string; errors?: AddressErrors };

/** The fields of one address. The browser keeps what was typed, so a refused order loses nothing. */
export function AddressFields({ kind, address, name, errors = {} }: Props) {
  const field = (key: string, complete: string) => ({ name: `${kind}.${key}`, autoComplete: `${kind} ${complete}`, maxLength: 120 });
  return (
    <div className="ck-fields">
      <TextField label="Full name" {...field("fullName", "name")} defaultValue={address?.fullName ?? name} error={errors.fullName} />
      <TextField label="Street address" {...field("line1", "address-line1")} defaultValue={address?.line1} error={errors.line1} />
      <TextField label="Apartment, suite or unit (optional)" {...field("line2", "address-line2")} defaultValue={address?.line2 ?? ""} error={errors.line2} />
      <TextField label="City" {...field("city", "address-level2")} defaultValue={address?.city} error={errors.city} />
      <div className="ck-pair">
        <SelectField label="State" name={`${kind}.region`} autoComplete={`${kind} address-level1`} defaultValue={address?.region ?? ""} error={errors.region}>
          <option value="" disabled>Choose a state</option>
          {US_STATES.map(([code, label]) => <option key={code} value={code}>{label}</option>)}
        </SelectField>
        <TextField label="ZIP code" {...field("postalCode", "postal-code")} inputMode="numeric" maxLength={10} defaultValue={address?.postalCode} error={errors.postalCode} />
      </div>
      <TextField label="Phone (optional)" {...field("phone", "tel")} type="tel" maxLength={40} hint="Only for questions about a delivery." defaultValue={address?.phone ?? ""} error={errors.phone} />
    </div>
  );
}

/** Read one address back out of the form. */
export function addressFrom(form: FormData, kind: AddressKind): Record<string, string> {
  const keys = ["fullName", "line1", "line2", "city", "region", "postalCode", "phone"];
  return Object.fromEntries(keys.map((key) => [key, String(form.get(`${kind}.${key}`) ?? "")]));
}
