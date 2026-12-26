// The words and colours for boxes, discs and fees, the same on every staff page.
import type { FeeStatus } from "@/lib/rentals/types";
import type { ReturnView } from "@/lib/rentals/rules";
import { dayText } from "@/lib/staff/format";
import { Status, type Tone } from "./parts";

const BOX: Record<string, [Tone, string]> = {
  open: ["plain", "Waiting for order 2"], ready: ["warn", "To pack"], packed: ["warn", "To ship"], shipped: ["good", "Shipped"], delivered: ["good", "Delivered"],
  returning: ["warn", "Coming back"], closed: ["plain", "Closed"], cancelled: ["plain", "Cancelled"],
};

/** Where a box is. A box past its return date says that instead of "Delivered". */
export function BoxStatus({ status, returns }: { status: string; returns?: ReturnView }) {
  if (returns?.partlyBack) return <Status tone={returns.pausesShipping ? "bad" : "warn"}>{returns.pausesShipping ? `Day ${returns.daysOut}, discs missing` : "Discs missing"}</Status>;
  if (status === "delivered" && returns?.pausesShipping) return <Status tone="bad">{`Day ${returns.daysOut}, overdue`}</Status>;
  const [tone, words] = BOX[status] ?? ["plain", status];
  return <Status tone={tone}>{words}</Status>;
}

export function returnText({ hasWindow, dueDay, daysOut }: ReturnView): string {
  if (daysOut === null) return "";
  return hasWindow && dueDay ? `Day ${daysOut}, return by ${dayText(dueDay)}` : `Day ${daysOut}, no return date`;
}

const FEE: Record<FeeStatus, [Tone, string]> = {
  pending: ["warn", "Waits for your decision"], notified: ["plain", "Member emailed, charge follows"], charged: ["good", "Charged"], waived: ["plain", "Waived"], failed: ["bad", "Payment failed"],
};
export const FeeState = ({ status }: { status: FeeStatus }) => <Status tone={FEE[status][0]}>{FEE[status][1]}</Status>;

export const SERVICE: Record<string, string> = { ground: "USPS Ground Advantage", priority: "USPS Priority Mail" };

const DONE: Record<string, string> = {
  "box.single_accepted": "Set to ship with one order", "box.single_declined": "Said no to one order alone", "box.copy_missing": "Copy is missing", "box.disc_left_out": "Disc left out of the box", "box.disc_packed": "Disc packed", "box.reminded": "Return reminder sent", "box.overdue": "Return date passed", "box.packed": "Box packed", "box.unpacked": "Box unpacked", "box.shipped": "Shipped",
  "box.tracking_corrected": "Tracking number corrected", "box.delivered": "Delivered", "box.new_label": "New return label noted", "box.return_scanned": "Return scanned by USPS",
  "box.closed": "Box closed", "box.single_requested": "The member asked to ship one order alone", "box.order_cancelled": "Order cancelled", "box.cancelled": "Box cancelled", "disc.checked_in": "Disc checked in", "disc.issue_reported": "Damage reported by the member",
};
export const doneText = (action: string) => DONE[action] ?? action;
