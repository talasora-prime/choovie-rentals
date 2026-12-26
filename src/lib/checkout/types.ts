/** An address as it was when the order was placed. */
export type PostalAddress = {
  fullName: string;
  email: string;
  line1: string;
  line2: string;
  city: string;
  region: string;
  postalCode: string;
  country: string;
  phone: string;
};

export type ShippingService = "ground" | "priority";

export const SHIPPING: Record<ShippingService, { name: string; days: string }> = {
  ground: { name: "USPS Ground Advantage", days: "2-5 business days" },
  priority: { name: "USPS Priority Mail", days: "1-3 business days" },
};

/** Priority Mail is paid once per box, whichever of its orders asks first. Ground is free. */
export const PRIORITY_SHIPPING_CENTS = 499;

export const NOTES_LIMIT = 500;
