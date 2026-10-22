import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { addresses } from "@/db/schema";

export type AddressKind = "billing" | "shipping";

export type AddressRecord = {
  id: string;
  kind: AddressKind;
  fullName: string;
  line1: string;
  line2: string | null;
  city: string;
  region: string;
  postalCode: string;
  country: string;
  phone: string | null;
};

export type AddressInput = {
  kind: AddressKind;
  fullName: string;
  line1: string;
  line2: string;
  city: string;
  region: string;
  postalCode: string;
  country: string;
  phone: string;
};

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

export function parseAddress(body: unknown): { ok: true; value: AddressInput } | { ok: false; error: string } {
  if (!body || typeof body !== "object") return { ok: false, error: "Enter the address." };
  const record = body as Record<string, unknown>;
  if ("userId" in record || "memberId" in record) return { ok: false, error: "The member is taken from the session." };
  const kind = record.kind;
  if (kind !== "billing" && kind !== "shipping") return { ok: false, error: "Choose billing or shipping." };
  const value: AddressInput = {
    kind,
    fullName: text(record.fullName),
    line1: text(record.line1),
    line2: text(record.line2),
    city: text(record.city),
    region: text(record.region),
    postalCode: text(record.postalCode),
    country: text(record.country) || "US",
    phone: text(record.phone),
  };
  if (!value.fullName || !value.line1 || !value.city || !value.region || !value.postalCode) {
    return { ok: false, error: "Enter the name, street, city, state, and postal code." };
  }
  if ([value.fullName, value.line1, value.line2, value.city, value.region, value.postalCode, value.country, value.phone].some((field) => field.length > 120)) {
    return { ok: false, error: "Use shorter address lines." };
  }
  return { ok: true, value };
}

export async function listAddresses(memberId: string): Promise<AddressRecord[]> {
  return db()
    .select({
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
    })
    .from(addresses)
    .where(eq(addresses.userId, memberId));
}

export async function saveAddress(memberId: string, input: AddressInput): Promise<AddressRecord> {
  const existing = await db()
    .select({ id: addresses.id })
    .from(addresses)
    .where(and(eq(addresses.userId, memberId), eq(addresses.kind, input.kind)))
    .limit(1);
  if (existing[0]) {
    const [row] = await db()
      .update(addresses)
      .set({
        fullName: input.fullName,
        line1: input.line1,
        line2: input.line2 || null,
        city: input.city,
        region: input.region,
        postalCode: input.postalCode,
        country: input.country,
        phone: input.phone || null,
        updatedAt: new Date(),
      })
      .where(and(eq(addresses.id, existing[0].id), eq(addresses.userId, memberId)))
      .returning({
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
      });
    return row;
  }
  const [row] = await db()
    .insert(addresses)
    .values({
      userId: memberId,
      kind: input.kind,
      fullName: input.fullName,
      line1: input.line1,
      line2: input.line2 || null,
      city: input.city,
      region: input.region,
      postalCode: input.postalCode,
      country: input.country,
      phone: input.phone || null,
    })
    .returning({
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
    });
  return row;
}
