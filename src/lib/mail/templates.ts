// The words of every email. Facts come from docs/WORKFLOW.md. Plain, short, no marketing.
import { FORMAT_LABEL, isDiscFormat } from "@/lib/catalog/types";
import { dollars } from "@/lib/plans";
import { LABEL_FEE_CENTS, LABEL_FEE_DAY, NOTICE_HOURS, PURCHASE_DAY, REMINDER_DAY, RETURN_DAY } from "@/lib/rentals/rules";
import type { EmailKind } from "@/lib/rentals/types";
import { longDayText } from "@/lib/staff/format";
import { SUPPORT_EMAIL } from "@/lib/support";

export type Block =
  | string
  | { list: string[] }
  | { facts: [label: string, value: string][] }
  /** `path` is one of our own pages, `url` a full address. */
  | { button: string; path?: string; url?: string };
export type Letter = { subject: string; blocks: Block[] };
type Data = Record<string, unknown>;

const text = (value: unknown, fallback = "") => (typeof value === "string" || typeof value === "number" ? String(value) : fallback);
const money = (value: unknown) => (typeof value === "number" ? dollars(value) : "the amount in your account");
const box = (data: Data) => `box ${text(data.boxNumber, "?")}`;
const Box = (data: Data) => `Box ${text(data.boxNumber, "?")}`;

function day(value: unknown): string {
  const moment = value instanceof Date ? value : typeof value === "string" ? new Date(value) : null;
  if (!moment || Number.isNaN(moment.getTime())) return "the date in your account";
  return longDayText(typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : moment);
}

function discs(data: Data): Block[] {
  const items = Array.isArray(data.discs) ? (data.discs as { name?: unknown; format?: unknown; cents?: unknown }[]) : [];
  const list = items.map((disc) => `${text(disc.name)} (${isDiscFormat(disc.format) ? FORMAT_LABEL[disc.format] : text(disc.format)})${typeof disc.cents === "number" ? `, ${dollars(disc.cents)}` : ""}`);
  return list.length ? [{ list }] : [];
}

const HOW_TO_RETURN = "To mail them back: put the discs in the same box, stick the return label over the shipping label, seal the box and drop it in any blue USPS mailbox.";
/** Discs that were not in a return that is otherwise here. Empty for an email about a whole box. */
const missing = (data: Data) => (Array.isArray(data.missing) ? data.missing.length : 0);
const missingDiscs = (n: number) => (n === 1 ? "1 disc is" : `${n} discs are`);
const REST = `Did you send the rest already, do you need a return label, or can't you find a disc? Email ${SUPPORT_EMAIL}.`;

const ASK = `Questions? Email ${SUPPORT_EMAIL}.`;

export const TEMPLATES: Record<EmailKind, (data: Data) => Letter> = {
  welcome: (data) => ({
    subject: "Welcome to Choovie Rentals",
    blocks: [
      `Hi${text(data.name) ? ` ${text(data.name)}` : ""}, your account is ready.`,
      "Choose a plan, then fill your Movie Queue. A box holds two orders and ships when both are placed. Shipping included both ways.",
      { button: "See the plans", path: "/subscribe/" },
      "And please confirm that this address is yours, so we know our emails reach you.",
      { button: "Confirm my email" },
    ],
  }),

  confirm_email: () => ({
    subject: "Confirm your email for Choovie Rentals",
    blocks: [
      "Shipping, return and fee emails go to this address. Please confirm that it is yours.",
      { button: "Confirm my email" },
      "The link works for 7 days. If you don't have an account with us, you can ignore this email.",
    ],
  }),

  // The link itself is added by the sender only. Staff never see it.
  password_reset: () => ({
    subject: "Reset your Choovie Rentals password",
    blocks: [
      "We received a request to reset the password of your Choovie Rentals account.",
      { button: "Choose a new password" },
      "The link works once and for 60 minutes. If you did not ask for this, you can ignore this email. Your password stays the same.",
    ],
  }),

  subscription_started: (data) => ({
    subject: `Your plan has started: ${text(data.planName)}`,
    blocks: [
      `Your plan ${text(data.planName)} is active.`,
      { facts: [["First month", money(data.amountCents)], ["Next month starts", day(data.periodEnd)]] },
      "Fill your Movie Queue next. A box holds two orders and ships when both are placed.",
      { button: "Open the Movie Queue", path: "/movie-que/" },
    ],
  }),

  subscription_changed: (data) => ({
    subject: `Your plan is now ${text(data.planName)}`,
    blocks: [
      `Your plan is now ${text(data.planName)}. A plan change is charged at the full price of the new plan.`,
      { facts: [["Charged", money(data.amountCents)], ["Next month starts", day(data.periodEnd)]] },
      { button: "Open your account", path: "/my-account/" },
    ],
  }),

  subscription_ending: (data) => ({
    subject: "Your Choovie plan is ending",
    blocks: [
      `Your plan ${text(data.planName)} ends on ${day(data.periodEnd)}. You can use it until then. There is no refund for the rest of the month.`,
      `Mail back any discs you still have. The same return dates apply after you cancel. ${HOW_TO_RETURN}`,
      { button: "Open your account", path: "/my-account/" },
    ],
  }),

  payment_failed: (data) => ({
    subject: "Your monthly payment didn't go through",
    blocks: [
      `We couldn't charge your card for your plan ${text(data.planName)}. ${text(data.reason)}`.trim(),
      { facts: [["Amount", money(data.amountCents)], ["Was due", day(data.due)], ["Next try", data.nextTry ? day(data.nextTry) : "None. Please pay it yourself"]] },
      data.nextTry
        ? "We try the card on your account again on that day. If you add another card before then, we charge that one."
        : "This was our last try. We won't charge this month again on our own. Add another card if you need to, then pay in My Account.",
      "New orders wait until the month is paid. You keep your Movie Queue. The return dates of discs you have at home stay the same.",
      { button: "Change your card", path: "/my-account/payment-methods/add/" },
      { button: "Pay now", path: "/my-account/subscriptions/" },
      ASK,
    ],
  }),

  payment_refunded: (data) => ({
    subject: `We sent back ${money(data.amountCents)}`,
    blocks: [
      `We sent ${money(data.amountCents)} back to the card you paid with.`,
      { facts: [["For", text(data.description)], ["You paid", money(data.paidCents)], ["Sent back", money(data.amountCents)]] },
      "Your bank usually needs 5 to 10 business days to show it.",
      ASK,
    ],
  }),

  order_waiting: (data) => ({
    subject: "Your discs are waiting for the second order",
    blocks: [
      `We have your first order for ${box(data)}:`,
      ...discs(data),
      "Your discs are waiting for the second order. Your box ships when order 2 is in. If you want this order sent alone, open My Account and choose \"Ask us to ship order 1 alone\".",
      { button: "Place order 2", path: "/movie-que/" },
    ],
  }),

  order_preparing: (data) => ({
    subject: `We are preparing ${box(data)}`,
    blocks: [
      `We are preparing ${box(data)}. Your latest order:`,
      ...discs(data),
      "We ship Monday to Friday, except on postal holidays. Orders placed after 8:00 a.m. Central may ship the next business day. You get the USPS tracking number when it leaves.",
    ],
  }),

  box_shipped: (data) => {
    const priority = data.service === "priority";
    return {
      subject: `${Box(data)} is on its way`,
      blocks: [
        `${Box(data)} has shipped:`,
        ...discs(data),
        { facts: [["USPS tracking number", text(data.trackingNumber)], ["Service", priority ? "USPS Priority Mail, 1-3 business days" : "USPS Ground Advantage, 2-5 business days"]] },
        { button: "Track the box", url: `https://tools.usps.com/go/TrackConfirmAction?tLabels=${encodeURIComponent(text(data.trackingNumber))}` },
        data.hasWindow === false ? "This box follows the policy in effect when it shipped." : `Mail your discs back within ${RETURN_DAY} days of delivery. We remind you ${RETURN_DAY - REMINDER_DAY} days before.`,
        HOW_TO_RETURN,
        "Is a disc damaged or does it not play? Tell us before you send it back, and a free replacement goes into your next box.",
      ],
    };
  },

  single_declined: (data) => ({
    subject: `${Box(data)} waits for order 2`,
    blocks: [
      `You asked us to ship order 1 of ${box(data)} alone. We can't do that this time.`,
      ...(text(data.reason) ? [{ facts: [["Reason", text(data.reason)]] } satisfies Block] : []),
      "Your discs stay reserved for you. The box ships when order 2 is in.",
      { button: "Place order 2", path: "/movie-que/" },
      ASK,
    ],
  }),

  disc_left_out: (data) => ({
    subject: `${Box(data)} ships without one disc`,
    blocks: [
      `We can't put this disc in ${box(data)}:`,
      ...discs(data),
      ...(text(data.reason) ? [{ facts: [["Reason", text(data.reason)]] } satisfies Block] : []),
      "It is back at the top of your Movie Queue. Nothing is charged for it. Your other discs ship as planned.",
      { button: "Open the Movie Queue", path: "/movie-que/" },
      ASK,
    ],
  }),

  return_reminder: (data) => missing(data) ? {
    subject: `${Box(data)}: ${missingDiscs(missing(data))} still out, return by ${day(data.dueDay)}`,
    blocks: [
      `Your return of ${box(data)} is here, but not complete. Still out:`,
      ...discs({ discs: data.missing }),
      `The return date is ${day(data.dueDay)}. After that, new boxes wait until the rest is on its way back.`,
      REST,
    ],
  } : ({
    subject: `Return ${box(data)} by ${day(data.dueDay)}`,
    blocks: [
      `The return date of ${box(data)} is ${day(data.dueDay)}.`,
      HOW_TO_RETURN,
      "After the return date, new boxes wait until USPS scans your return. If it is already on its way, you don't need to do anything.",
      `Need more time, or lost the label or the box? Email ${SUPPORT_EMAIL} before your return date.`,
    ],
  }),

  return_overdue: (data) => missing(data) ? {
    subject: `${Box(data)}: ${missingDiscs(missing(data))} past the return date`,
    blocks: [
      `Your return of ${box(data)} is here, but not complete. Still out:`,
      ...discs({ discs: data.missing }),
      `The return date was ${day(data.dueDay)}. New boxes ship again when the rest is on its way back.`,
      `Not back by day ${PURCHASE_DAY} after delivery: we may charge the replacement cost of each missing disc. We always email before any charge.`,
      REST,
    ],
  } : ({
    subject: `${Box(data)} is past its return date`,
    blocks: [
      `The return date of ${box(data)} was ${day(data.dueDay)}, and we've seen no USPS scan. New boxes ship again when USPS scans your return.`,
      HOW_TO_RETURN,
      `No scan by day ${LABEL_FEE_DAY} after delivery: we send a new return label and charge ${dollars(LABEL_FEE_CENTS)}. Not back by day ${PURCHASE_DAY}: the discs count as purchased, at replacement cost. We always email before any charge.`,
      `Lost the label or the box? Email ${SUPPORT_EMAIL}.`,
    ],
  }),

  label_fee_notice: (data) => ({
    subject: `New return label for ${box(data)}: ${money(data.amountCents)}`,
    blocks: [
      `It is ${LABEL_FEE_DAY} days or more since ${box(data)} was delivered, and we've seen no USPS scan of your return. We are sending you a new return label. It costs ${money(data.amountCents)}.`,
      `We charge it ${NOTICE_HOURS} hours after this email at the earliest. If USPS scans your return before that, you pay nothing.`,
      "Still with you:",
      ...discs(data),
      HOW_TO_RETURN,
      ASK,
    ],
  }),

  purchase_notice: (data) => ({
    subject: `Discs from ${box(data)} count as purchased: ${money(data.amountCents)}`,
    blocks: [
      `We have not received these discs from ${box(data)}, ${PURCHASE_DAY} days or more after delivery. They now count as purchased:`,
      ...discs(data),
      { facts: [["Replacement cost in all", money(data.amountCents)]] },
      `We charge it ${NOTICE_HOURS} hours after this email at the earliest. Did you send them back, or do you think this is wrong? Tell us before then.`,
      ASK,
    ],
  }),

  damage_notice: (data) => ({
    subject: `Damaged disc in ${box(data)}: ${money(data.amountCents)}`,
    blocks: [
      `A disc from ${box(data)} came back with damage that was not reported to us before:`,
      ...discs(data),
      { facts: [["Charge", money(data.amountCents)]] },
      `We charge it ${NOTICE_HOURS} hours after this email at the earliest. Do you think this is wrong? Tell us before then.`,
      ASK,
    ],
  }),

  items_returned: (data) => ({
    subject: `Thank you, ${box(data)} is back`,
    blocks: [
      `We received and checked in your discs from ${box(data)}:`,
      ...discs(data),
      "Your next box opens as soon as your month has new orders available.",
      { button: "Open the Movie Queue", path: "/movie-que/" },
    ],
  }),

  /** A question from the contact form, for whoever answers it. */
  contact_copy: (data) => ({
    subject: `Question from ${text(data.name, "a visitor").slice(0, 60)}`,
    blocks: [{ facts: [["Name", text(data.name, "Not given")], ["Email", text(data.email, "Not given")]] }, "Question from the contact form:", text(data.question, "(empty)")],
  }),
};
