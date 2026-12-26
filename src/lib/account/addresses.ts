import { asc, eq } from "drizzle-orm";
import { db, type DbOrTx } from "@/db";
import { addresses } from "@/db/schema";
import { now } from "@/lib/clock";
import { cleanText } from "@/lib/text";
import { isState } from "./states";

export type AddressKind = "billing" | "shipping";
/** Choovie ships inside the United States only. */
export type AddressInput = { kind: AddressKind; fullName: string; line1: string; line2: string; city: string; region: string; postalCode: string; country: "US"; phone: string };
export type AddressRecord = Omit<AddressInput, "line2" | "country" | "phone"> & { id: string; line2: string | null; country: string; phone: string | null };
export type AddressErrors = Partial<Record<keyof AddressInput, string>>;
export type AddressCheck = { ok: true; value: AddressInput } | { ok: false; error: string; errors: AddressErrors };

const text = (value: unknown) => cleanText(value).replace(/\s+/g, " ");

/** One check for the account and the checkout. Every wrong field gets its own message. */
export function parseAddress(input: unknown): AddressCheck {
  const fields = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const errors: AddressErrors = {};
  const kind = fields.kind === "billing" ? "billing" : "shipping";
  if (fields.kind !== "billing" && fields.kind !== "shipping") errors.kind = "Choose the delivery or the billing address.";
  const value: AddressInput = {
    kind,
    fullName: text(fields.fullName),
    line1: text(fields.line1),
    line2: text(fields.line2),
    city: text(fields.city),
    region: text(fields.region).toUpperCase(),
    postalCode: text(fields.postalCode),
    country: "US",
    phone: text(fields.phone),
  };
  if (!value.fullName) errors.fullName = "Enter the name on the mailbox.";
  if (!value.line1) errors.line1 = "Enter the street and house number.";
  if (!value.city) errors.city = "Enter the city.";
  if (!isState(value.region)) errors.region = "Choose a state.";
  if (!/^\d{5}(-\d{4})?$/.test(value.postalCode)) errors.postalCode = "Enter a ZIP code with 5 digits, such as 53202.";
  if (value.phone && !/^[+()\d .-]{7,20}$/.test(value.phone)) errors.phone = "Enter the phone number with area code, or leave it empty.";
  for (const field of ["fullName", "line1", "line2", "city"] as const) {
    if (value[field].length > 120) errors[field] = "Use at most 120 characters.";
  }
  const first = Object.values(errors)[0];
  return first ? { ok: false, error: first, errors } : { ok: true, value };
}

const columns = {
  id: addresses.id,
  kind: addresses.kind,
  fullName: addresses.fullName,
  line1: addresses.line1,
  line2: addresses.line2,
  city: addresses.city,
  region: addresses.region,
  postalCode: addresses.postalCode,
  country: addresses.country,
  phone: addresses.phone,
};

export async function listAddresses(memberId: string): Promise<AddressRecord[]> {
  return db().select(columns).from(addresses).where(eq(addresses.userId, memberId)).orderBy(asc(addresses.kind));
}

/** One address of each kind. Saving again replaces it. */
export async function saveAddress(memberId: string, input: AddressInput, database: DbOrTx = db()): Promise<AddressRecord> {
  const values = { ...input, line2: input.line2 || null, phone: input.phone || null, updatedAt: now() };
  const [row] = await database
    .insert(addresses)
    .values({ userId: memberId, ...values })
    .onConflictDoUpdate({ target: [addresses.userId, addresses.kind], set: values })
    .returning(columns);
  return row!;
}
