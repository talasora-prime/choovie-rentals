import { CartError } from "./types";

/** Client price fields. None of these are stored. A non-zero value rejects the request. */
export const CLIENT_PRICE_KEYS = ["priceCents", "unitPriceCents", "price", "amount", "totalCents", "shippingCents", "unitAmount"] as const;

/**
 * The rental price is server-owned. An omitted price is derived as 0 cents.
 * An explicit 0 is ignored and not stored. Any other supplied price is rejected.
 */
export function assertServerOwnsPrice(body: object): void {
  const record = body as Record<string, unknown>;
  for (const key of CLIENT_PRICE_KEYS) {
    if (!Object.prototype.hasOwnProperty.call(record, key)) continue;
    if (record[key] !== 0) {
      throw new CartError("price_rejected", "A rental line price must be zero.");
    }
  }
}
