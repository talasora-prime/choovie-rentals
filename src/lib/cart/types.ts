/** Canonical disc formats. Stored and compared exactly. */
export const CANONICAL_FORMATS = ["4K UHD", "Blu-Ray", "Blu-Ray + Blu-Ray 3D", "DVD"] as const;

export type DiscFormat = (typeof CANONICAL_FORMATS)[number];

export type CartLine = {
  id: string;
  memberId: string;
  slug: string;
  title: string;
  format: DiscFormat;
  priceCents: 0;
};

export type CartSnapshot = {
  memberId: string;
  lines: CartLine[];
  count: number;
  subtotalCents: 0;
};

export class CartError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = "CartError";
    this.code = code;
  }
}

export function isCanonicalFormat(value: string): value is DiscFormat {
  return (CANONICAL_FORMATS as readonly string[]).includes(value);
}
