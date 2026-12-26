import type { AddressKind } from "@/lib/account/addresses";

export const ADDRESS_WORDS = {
  shipping: { title: "Shipping address", use: "Your boxes go here." },
  billing: { title: "Billing address", use: "This goes with your card." },
} satisfies Record<AddressKind, { title: string; use: string }>;
