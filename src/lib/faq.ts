// FAQ copy. Full-page answers are the Figma accordion properties (frame 985:792).
// Homepage questions and the open subscription answer are the homepage frames.
// The homepage crops leave the $0.01 and packaging answers closed, so those two
// answers stay the public homepage sentences and are not rewritten to match /faq.

export type FaqItem = {
  id: string;
  question: string;
  answer: string;
};

export type FaqGroup = {
  id: string;
  label: string;
  items: FaqItem[];
};

export const faqGroups: FaqGroup[] = [
  {
    id: "subscriptions",
    label: "Subscriptions & payments",
    items: [
      {
        id: "change-subscription",
        question: "How do I change, cancel or pause my subscription?",
        answer:
          "Once you have an account, you can manage your subscription in “My Account” at the top right of the website.\n\nIf you upgrade or downgrade, you will be charged the full amount of the new plan. Choovie recommends using your current plan fully before making a change.",
      },
      {
        id: "placeholder-charge",
        question: "Why does checkout show a $0.01 charge?",
        answer: "The $0.01 amount is a processing placeholder. No payment will be taken for this placeholder.",
      },
    ],
  },
  {
    id: "shipping",
    label: "Shipping & delivery",
    items: [
      {
        id: "shipping-included",
        question: "Is shipping included in my subscription?",
        answer:
          "USPS Ground Advantage shipping is included with every subscription plan. Delivery typically takes 2–5 business days.\n\nYou can choose USPS Priority Mail at checkout for faster delivery, typically 1–3 business days.",
      },
      {
        id: "delivery-time",
        question: "How long does delivery take?",
        answer:
          "Rentals are sent by USPS Ground Advantage, which typically takes 2–5 business days. The prepaid return envelope also uses Ground Advantage.\n\nFor an additional fee, you can upgrade to USPS Priority Mail at checkout, with an estimated delivery time of 1–3 business days.",
      },
      {
        id: "when-ship",
        question: "When will my order ship?",
        answer:
          "Orders ship Monday–Friday, except during postal holidays or closures. Orders placed after 8:00 a.m. CST may ship the following business day.",
      },
      {
        id: "ship-from",
        question: "Where do rentals ship from?",
        answer: "Rentals are shipped from and returned to Milwaukee, Wisconsin.",
      },
      {
        id: "packaging",
        question: "How are my discs packaged?",
        answer:
          "Your order is shipped in an 11 × 8.5-inch bubble mailer via USPS Ground Advantage, with tracking and an estimated delivery time of 2–5 business days.\n\nInside, discs are secured in a 9 × 6-inch bubble mailer with a return label. USPS Priority Mail is also available, with tracking and an estimated delivery time of 1–3 business days.",
      },
      {
        id: "usps-delay",
        question: "What if USPS is delayed? Will I be charged a late fee?",
        answer:
          "If your rentals have not arrived within 7 business days of the shipping date, contact Choovie by email. Choovie will address the delivery issue.",
      },
    ],
  },
  {
    id: "rentals",
    label: "Rentals & returns",
    items: [
      {
        id: "keep-rentals",
        question: "How long can I keep my rentals?",
        answer:
          "You can keep your rentals for as long as you wish. You must return your current order before placing a new one.\n\nIf you cancel your subscription, return any outstanding order within 30 days of cancellation. Additional charges may apply, and legal action may be taken to recover the value of unreturned items, as outlined in the Terms and Conditions.",
      },
      {
        id: "next-order",
        question: "Can I place my next order before you receive my return?",
        answer:
          "You can place your next order once your current discs are on their way back—whether you drop them in your mailbox or take them to the post office.",
      },
      {
        id: "lost-envelope",
        question: "What if I lose my return envelope?",
        answer:
          "Contact Choovie by email to request a return option. You can also mail your order to:\n\nCHOOVIE RENTALS, LLC\nPO BOX 510740\nMILWAUKEE, WI 53203-0133",
      },
    ],
  },
  {
    id: "disc-care",
    label: "Disc care & responsibilities",
    items: [
      {
        id: "damaged-disc",
        question: "What if a disc arrives damaged or will not play?",
        answer:
          "First, try cleaning the disc using Choovie’s disc-cleaning guide. If it still does not play properly, contact Choovie to request a replacement. Choovie says a replacement will be sent as soon as possible.\n\nUnder the Terms and Conditions, you may be responsible for the replacement cost if a returned disc has playback issues that you did not report first. All returned discs are inspected and cleaned for future rentals.",
      },
      {
        id: "renter-responsibilities",
        question: "What are my responsibilities as a renter?",
        answer: "Please read Choovie’s Terms, Conditions & Renter’s Agreement for information about your responsibilities.",
      },
    ],
  },
  {
    id: "help",
    label: "Help & email support",
    items: [
      {
        id: "order-emails",
        question: "Which order and return emails will I receive?",
        answer:
          "After you place an order, you will receive a “preparing order” email. When your items are returned, you will receive an “items returned” notification.\n\nIf you do not see these messages, check your spam folder.",
      },
      {
        id: "missing-reply",
        question: "Why have I not received a confirmation or reply?",
        answer: "Check your spam folder. If possible, mark emails from Choovie as “not spam”.",
      },
      {
        id: "phone-support",
        question: "Can I call Choovie for help?",
        answer: "Choovie is not able to take calls at this time. Please contact Choovie by email.",
      },
    ],
  },
];

export const faqTopics = [{ id: "all", label: "All topics" }, ...faqGroups.map((group) => ({ id: group.id, label: group.label }))];

export const firstOpenFaqId = faqGroups[0].items[0].id;

export type HomeFaqItem = {
  id: string;
  /** Canonical question in `faqGroups`. Homepage wording can differ for its own frame. */
  sourceId: string;
  question: string;
  answer: string;
  showAccount: boolean;
};

export function faqById(id: string): FaqItem | undefined {
  for (const group of faqGroups) {
    const item = group.items.find((entry) => entry.id === id);
    if (item) return item;
  }
  return undefined;
}

/**
 * Supplied copy that does not agree. The strings stay as written in their frames.
 * Nothing here chooses packaging, reorder, billing, or email policy.
 */
export const unresolvedFaqFacts = [
  {
    id: "packaging",
    ids: ["packaging", "home-packaging"],
    detail: "The full FAQ says an 11 × 8.5-inch bubble mailer. The homepage frame says a reusable 6x6x2 cardboard box.",
  },
  {
    id: "reorder",
    ids: ["keep-rentals", "next-order"],
    detail: "One answer says the current order must be returned before a new one. The other says the next order can be placed once the discs are on the way back.",
  },
] as const;

export const homeFaq: HomeFaqItem[] = [
  {
    id: "home-subscription",
    sourceId: "change-subscription",
    question: "How can I cancel, upgrade, downgrade or pause/suspend my subscription?",
    answer:
      "You have complete authority over your account. To manage it, you can visit the “My Account” section located in the top right corner of our website. There you will be in charge of every area of your subscription.\n\nIf you decide to upgrade or downgrade your subscription, you will be charged the full amount of the new subscription plan. We recommend fully utilizing your current plan before making changes to maximize your value.",
    showAccount: true,
  },
  {
    id: "home-placeholder",
    sourceId: "placeholder-charge",
    question: "Why am I being charged $0.01 at checkout?",
    answer: "The $0.01 fee is a place holder for processing.\n\nNO PAYMENT WILL BE TAKEN.",
    showAccount: false,
  },
  {
    id: "home-packaging",
    sourceId: "packaging",
    question: "How will my discs be packaged?",
    answer:
      "Each Choovie order ships in a reusable 6x6x2 cardboard box via USPS Ground Advantage, which includes tracking and an estimated delivery time of 2-5 business days.\n\nThis same box doubles as your return box.\n\nPlace the included return label over the delivery label, seal it with the provided strips of tape, and drop it at the post office or a blue USPS mailbox.\n\nIf you opt for USPS Priority Mail, you’ll get a faster 1-3 business day delivery.",
    showAccount: false,
  },
];

export function faqItemCount(): number {
  return faqGroups.reduce((count, group) => count + group.items.length, 0);
}

export function filterFaq(query: string, topicId: string): FaqGroup[] {
  const needle = query.trim().toLowerCase();
  return faqGroups
    .filter((group) => topicId === "all" || group.id === topicId)
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => {
        if (!needle) return true;
        return `${item.question}\n${item.answer}`.toLowerCase().includes(needle);
      }),
    }))
    .filter((group) => group.items.length > 0);
}
