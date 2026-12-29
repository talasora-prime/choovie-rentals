// Shared words for the rental process. The rules behind them are in docs/WORKFLOW.md.

export type UserRole = "member" | "staff" | "admin";

export const COPY_STATUSES = ["available", "reserved", "out", "damaged", "lost", "sold", "retired"] as const;
/** available: on the shelf. reserved: promised to an order. out: in a box. sold: kept past day 60 and paid for. */
export type CopyStatus = (typeof COPY_STATUSES)[number];

export const BOX_STATUSES = ["open", "ready", "packed", "shipped", "delivered", "returning", "closed", "cancelled"] as const;
/**
 * open: waiting for its second order. ready: staff can pack it. returning: USPS scanned the return.
 * closed: every disc is checked in, lost or purchased.
 */
export type BoxStatus = (typeof BOX_STATUSES)[number];

/** Boxes the member has not finished with. They count toward the plan's box limit. */
export const LIVE_BOX_STATUSES = ["open", "ready", "packed", "shipped", "delivered", "returning"] as const satisfies readonly BoxStatus[];

/** damaged_reported: the member told us first, so it is free. */
export type DiscCondition = "ok" | "damaged" | "damaged_reported" | "lost" | "purchased";

export type FeeKind = "label" | "replacement" | "damage";
export type FeeStatus = "pending" | "notified" | "charged" | "waived" | "failed";

export const EMAIL_KINDS = [
  "welcome",
  "confirm_email",
  "password_reset",
  "subscription_started",
  "subscription_changed",
  "subscription_ending",
  "payment_failed",
  "payment_refunded",
  "order_preparing",
  "order_waiting",
  "single_declined",
  "disc_left_out",
  "box_shipped",
  "return_reminder",
  "return_overdue",
  "label_fee_notice",
  "purchase_notice",
  "damage_notice",
  "items_returned",
  "contact_copy",
] as const;
export type EmailKind = (typeof EMAIL_KINDS)[number];
