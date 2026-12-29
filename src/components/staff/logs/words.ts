import type { BoxStatus, EmailKind, FeeStatus } from "@/lib/rentals/types";
import type { Tone } from "../parts";

export const EMAIL_NAMES: Record<EmailKind, string> = {
  welcome: "Welcome", confirm_email: "Confirm the address", password_reset: "Password reset", subscription_started: "Plan started", subscription_changed: "Plan changed", subscription_ending: "Plan ending", payment_failed: "Payment failed", payment_refunded: "Refund",
  order_waiting: "Waiting for order 2", single_declined: "Order 1 not sent alone", disc_left_out: "Disc left out", order_preparing: "Preparing the box", box_shipped: "Box shipped", return_reminder: "Return reminder", return_overdue: "Return overdue",
  label_fee_notice: "Label fee notice", purchase_notice: "Purchase notice", damage_notice: "Damage notice", items_returned: "Discs are back", contact_copy: "Contact form question",
};
export const emailName = (kind: string) => EMAIL_NAMES[kind as EmailKind] ?? kind.replace(/_/g, " ");

/** held: kept here on purpose. queued: goes out, or is held, with the next run. */
export const EMAIL_STATE: Record<string, { label: string; tone: Tone }> = {
  held: { label: "Held here", tone: "plain" }, queued: { label: "Waiting for the next run", tone: "plain" }, sent: { label: "Sent", tone: "good" }, failed: { label: "Failed", tone: "bad" },
};

export const BOX_STATE: Record<BoxStatus, string> = {
  open: "Waiting for order 2", ready: "Ready to pack", packed: "Packed", shipped: "Shipped", delivered: "With the member", returning: "Coming back", closed: "Closed", cancelled: "Cancelled",
};
export const FEE_STATE: Record<FeeStatus, { label: string; tone: Tone }> = {
  pending: { label: "Needs a decision", tone: "warn" }, notified: { label: "Member was emailed", tone: "plain" }, charged: { label: "Charged", tone: "good" }, waived: { label: "Waived", tone: "plain" }, failed: { label: "Payment failed", tone: "bad" },
};
export const PAYMENT_STATE: Record<string, { label: string; tone: Tone }> = {
  succeeded: { label: "Paid", tone: "good" }, failed: { label: "Failed", tone: "bad" }, started: { label: "Started, no answer yet", tone: "warn" }, refunded: { label: "Refunded", tone: "plain" },
};
export const PLAN_STATE: Record<string, { label: string; tone: Tone }> = { active: { label: "Active", tone: "good" }, paused: { label: "Plan paused", tone: "warn" }, cancelled: { label: "Ended", tone: "plain" } };
