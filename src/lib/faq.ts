// Every question on /faq, in our own words. The rules are in docs/WORKFLOW.md, the numbers come from the code that applies them.
import { PRIORITY_SHIPPING_CENTS } from "@/lib/checkout/types";
import { dollars, planBySlug, plans } from "@/lib/plans";
import { LABEL_FEE_CENTS, LABEL_FEE_DAY, PURCHASE_DAY, REMINDER_DAY, RETURN_DAY, RETURN_WINDOW_STARTS, boxesPerMonth } from "@/lib/rentals/rules";
import { SUPPORT_EMAIL } from "@/lib/support";

export type FaqItem = {
  /** The anchor in the address bar. Never change one: people link to them. */
  id: string;
  question: string;
  answer: string[];
  /** A short dated list between the first paragraph and the rest. */
  steps?: { label: string; text: string }[];
  links?: { href: string; label: string }[];
  /** Other words people search for. Not shown. */
  also?: string;
};

export type FaqGroup = { id: string; label: string; items: FaqItem[] };

const infinite = planBySlug("infinite")!;
const discsPerOrder = [...new Set(plans.map((plan) => plan.atATime))].join(" or ");
const labelFee = dollars(LABEL_FEE_CENTS);
const windowStarts = new Intl.DateTimeFormat("en-US", { dateStyle: "long", timeZone: "UTC" }).format(new Date(RETURN_WINDOW_STARTS));
const whichOrders = `These rules apply to orders shipped on or after ${windowStarts}. Orders shipped earlier follow the policy in effect when they shipped.`;
const ground = "USPS Ground Advantage usually takes 2-5 business days";
const priority = `USPS Priority Mail usually takes 1-3 business days and costs ${dollars(PRIORITY_SHIPPING_CENTS)}`;

export const faqGroups: FaqGroup[] = [
  {
    id: "ordering",
    label: "Ordering and your box",
    items: [
      {
        id: "how-does-choovie-ship-my-orders",
        question: "How does Choovie ship my orders?",
        answer: [
          `Two orders fill one box. An order is ${discsPerOrder} discs, depending on your plan. When both orders are in, we ship them together.`,
          "Placed only one order? Your discs are waiting for the second order.",
          `On ${infinite.name} you get ${boxesPerMonth(infinite)} boxes a month. Place all ${infinite.ordersPerMonth} orders at once and we ship both boxes, or place 2 now and 2 later. Each box ships when its 2 orders are in.`,
        ],
        links: [{ href: "/subscribe", label: "Compare the plans" }],
        also: "how it works fill two second order batch",
      },
      {
        id: "why-hasnt-my-order-shipped-yet",
        question: "Why hasn't my order shipped yet?",
        answer: [
          "Most likely we are waiting for your second order. Place it and we ship both together, usually within 1-2 business days. If you want us to send what you have now, ask us in My Account.",
          `Shipping also pauses when discs you have are past their return date and USPS has not scanned the return. That applies to orders shipped on or after ${windowStarts}.`,
        ],
        also: "waiting paused delay not sent",
      },
      {
        id: "can-i-get-one-order-shipped-without-waiting-for-the-second",
        question: "Can I get one order shipped without waiting for the second?",
        answer: [
          "Yes. Open the box in My Account and choose \"Ask us to ship order 1 alone\". We look at your request and email you. Most members like both orders together, but it is not a hard rule.",
          `You can also email us at ${SUPPORT_EMAIL}.`,
        ],
        links: [{ href: "/my-account/orders", label: "Open your orders" }],
        also: "single order half box",
      },
      {
        id: "how-fast-is-turnaround",
        question: "How fast is turnaround?",
        answer: [`When both orders are in, we usually ship within 1-2 business days. ${ground}, with tracking. ${priority}.`],
        also: "speed quick time",
      },
      {
        id: "when-will-my-order-ship",
        question: "When will my order be shipped once it is placed and preparing?",
        answer: ["We ship Monday to Friday, except on postal holidays. Orders placed after 8:00 a.m. Central may ship the next business day."],
        also: "weekend holiday cutoff",
      },
      {
        id: "do-i-have-to-wait-before-placing-a-new-order",
        question: "Do I have to wait for you to receive my return before placing a new order?",
        answer: [
          "For your next box, yes. It opens when your returned discs are checked in and your new month's orders are available. We usually check discs in within 1-2 business days after they arrive.",
          "You can place the second order of a box you already started at any time.",
          "Mail your discs back as soon as you are done and you can order again sooner.",
          whichOrders,
        ],
        also: "next box order again",
      },
    ],
  },
  {
    id: "shipping",
    label: "Shipping and delivery",
    items: [
      {
        id: "is-shipping-free",
        question: "Are there any shipping costs, or is shipping free?",
        answer: [`Shipping is included both ways with every plan, by USPS Ground Advantage. ${ground}. Want it faster? Choose Priority Mail at checkout. ${priority}.`],
        also: "postage price cost priority",
      },
      {
        id: "how-long-will-delivery-take",
        question: "How long will it take the rentals to get to me?",
        answer: [`${ground}. ${priority}. You choose at checkout.`, "The label for your return is prepaid and comes in the box. It uses Ground Advantage."],
        also: "arrive days tracking",
      },
      {
        id: "how-will-my-discs-be-packaged",
        question: "How will my discs be packaged?",
        answer: ["In a reusable 6x6x2 cardboard box that keeps the discs safe on the way. The same box is your return box, with a return label and tape strips inside."],
        also: "packaging case cardboard",
      },
      {
        id: "where-are-the-rentals-shipped-from",
        question: "Where are the rentals shipped from?",
        answer: ["From Milwaukee, WI. They come back to Milwaukee too."],
        also: "location wisconsin",
      },
      {
        id: "will-i-get-an-email-when-my-order-ships",
        question: "Will I get an email when my order ships and when my return arrives?",
        answer: [
          "Yes. After you place an order we email you that we are preparing it. When your box ships, you get the USPS tracking number. When your discs are back with us, you get an email that they have arrived.",
          "Can't find one? Look in your spam folder.",
        ],
        also: "notification tracking number confirmation",
      },
      {
        id: "what-if-usps-is-delayed",
        question: "What if there is a delay with USPS? Will I be charged a late fee?",
        answer: [
          `Your ${RETURN_DAY} days start only when USPS confirms delivery, so a slow delivery costs you no time.`,
          "If your rentals have not arrived 7 business days after the ship date, email us and we will sort it out.",
        ],
        also: "lost missing not arrived",
      },
    ],
  },
  {
    id: "returns",
    label: "Returns",
    items: [
      {
        id: "how-long-can-i-keep-my-rentals",
        question: "How long can I keep my rentals?",
        answer: [
          `Mail your discs back within ${RETURN_DAY} days of delivery. The ${RETURN_DAY} days start when USPS delivers your box. We email you a reminder ${RETURN_DAY - REMINDER_DAY} days before your return date.`,
          whichOrders,
        ],
        also: "due date late three weeks return window",
      },
      {
        id: "what-happens-if-i-miss-my-return-date",
        question: "What happens if I miss my return date?",
        answer: [
          "We always email you before any charge. Need more time? Email us before your return date.",
          `USPS return labels are valid for a limited time. If you mail your discs after yours expires, a new label costs ${labelFee}. You are responsible for having a valid label, and we are happy to help.`,
          whichOrders,
        ],
        steps: [
          { label: `Day ${RETURN_DAY}`, text: "Your return date. After it, new shipments pause until USPS scans your return." },
          { label: `Day ${LABEL_FEE_DAY}`, text: `No USPS scan yet? We email you a new return label and charge a ${labelFee} label fee.` },
          { label: `Day ${PURCHASE_DAY}`, text: "Discs we have not received count as purchased. We charge the current replacement cost of each disc." },
        ],
        links: [{ href: "/terms-and-conditions#return-window", label: "Read the full rule in the terms" }],
        also: "late fee overdue charge penalty extension replacement cost expired label",
      },
      {
        id: "how-do-i-return-my-discs",
        question: "How do I return my discs?",
        answer: [
          "Use the box they came in. Put the return label over the shipping label, close the box with the clear tape strips, and drop it at the post office or in any blue USPS mailbox. We email you when it arrives.",
        ],
        also: "send back mailbox label tape",
      },
      {
        id: "why-is-there-a-return-window",
        question: "Why is there a return window?",
        answer: [
          `We are a small shop with a focused library. When discs come back within ${RETURN_DAY} days, new releases and hard-to-find titles are there for every member, including you. The window applies to orders shipped on or after ${windowStarts}.`,
        ],
        also: "reason policy change",
      },
      {
        id: "what-if-a-disc-is-damaged",
        question: "What if my disc arrives damaged or won't play?",
        answer: [
          "First try cleaning it: wipe from the center outward with a soft, lint-free cloth.",
          "Still not working? Open the box in My Account and choose \"Report a damaged disc\", or email us. A replacement comes in your next box, free. Tell us right away, so the disc doesn't go to the next member.",
          "If a disc comes back with new damage that nobody told us about, we may charge its replacement cost.",
        ],
        links: [{ href: "/my-account/orders", label: "Open your orders" }, { href: "/terms-and-conditions#damaged-discs", label: "Read how we check discs" }],
        also: "scratched broken skip playback clean",
      },
      {
        id: "what-if-i-lost-my-return-label-or-box",
        question: "What if I lost my return label or box?",
        answer: [
          `Email ${SUPPORT_EMAIL} and we will help you get a new label or box.`,
          "You can also mail your discs to: Choovie Rentals, LLC, PO Box 510740, Milwaukee, WI 53203-0133.",
        ],
        also: "address missing",
      },
      {
        id: "what-obligations-do-i-have",
        question: "What obligations do I have as a renter?",
        answer: ["Handle the discs with care, mail them back by your return date, and tell us when something is wrong with one. The terms have the full agreement."],
        links: [{ href: "/terms-and-conditions", label: "Read the terms and conditions" }],
        also: "rules agreement responsibilities",
      },
    ],
  },
  {
    id: "account",
    label: "Account and billing",
    items: [
      {
        id: "how-do-i-cancel-or-change-my-plan",
        question: "How do I cancel, upgrade, downgrade or pause my subscription?",
        answer: [
          "Log in and open My Account, at the top right of every page. You can do all of it there.",
          "When you upgrade or downgrade, you pay the full price of the new plan. Use up your current month first to get the most out of it.",
          "When you cancel, your plan runs until the end of the billing cycle. We don't refund the rest of it. Discs you still have follow the same return dates.",
        ],
        links: [{ href: "/my-account", label: "Open My Account" }],
        also: "refund suspend switch stop membership",
      },
      {
        id: "what-do-i-pay-at-checkout",
        question: "What do I pay at checkout for my discs?",
        answer: [`$0.00 today, included in your plan. You pay only if you choose Priority Mail, which costs ${dollars(PRIORITY_SHIPPING_CENTS)}.`],
        also: "charge penny price cost card",
      },
      {
        id: "can-i-call-for-help",
        question: "Can I call with questions or if I need help?",
        answer: [`We are a small shop, so email is the fastest way to reach us. We read every message ourselves and usually reply within 1-2 business days. Write to ${SUPPORT_EMAIL}.`],
        also: "phone number telephone contact support",
      },
      {
        id: "why-did-i-not-get-an-email",
        question: "Why did I not get a confirmation email or a reply?",
        answer: [`Look in your spam folder. If it is there, mark emails from ${SUPPORT_EMAIL} as "not spam".`],
        also: "missing junk",
      },
    ],
  },
];

export const faqItems: FaqItem[] = faqGroups.flatMap((group) => group.items);

export function faqById(id: string): FaqItem {
  const item = faqItems.find((entry) => entry.id === id);
  if (!item) throw new Error(`No question with id ${id}`);
  return item;
}

/** The five questions the original shows on its home page. */
export const homeFaq: FaqItem[] = [
  "how-does-choovie-ship-my-orders",
  "why-hasnt-my-order-shipped-yet",
  "how-long-can-i-keep-my-rentals",
  "what-happens-if-i-miss-my-return-date",
  "how-do-i-return-my-discs",
].map(faqById);

/** The whole answer as plain text, for search and for search engines. */
export function answerText(item: FaqItem): string {
  const [first, ...rest] = item.answer;
  return [first, ...(item.steps ?? []).map((step) => `${step.label}: ${step.text}`), ...rest].join(" ");
}

const plain = (text: string) => text.toLowerCase().replace(/[’']/g, "").replace(/[^a-z0-9$.]+/g, " ");

/** Every word must appear somewhere in the question, the answer or its extra words. */
export function filterFaq(query: string): FaqGroup[] {
  const words = plain(query).split(" ").filter(Boolean);
  if (words.length === 0) return faqGroups;
  return faqGroups.flatMap((group) => {
    const items = group.items.filter((item) => {
      const text = plain(`${item.question} ${answerText(item)} ${item.also ?? ""}`);
      return words.every((word) => text.includes(word));
    });
    return items.length > 0 ? [{ ...group, items }] : [];
  });
}
