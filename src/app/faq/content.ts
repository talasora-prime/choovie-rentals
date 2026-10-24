import { FAQ_ACCOUNT_CONTROLS, FAQ_ACCOUNT_DATES } from "@/components/marketing/figma-assets";

export const SUPPORT_EMAIL = "customersupport@choovierentals.com";

export type FaqTopic = {
  id: string;
  label: string;
};

export type FaqItem = {
  id: string;
  topic: string;
  question: string;
  paragraphs: readonly string[];
  images?: readonly { src: string; alt: string }[];
};

export const topics: readonly FaqTopic[] = [
  { id: "all", label: "All topics" },
  { id: "subscriptions", label: "Subscriptions & payments" },
  { id: "shipping", label: "Shipping & delivery" },
  { id: "rentals", label: "Rentals & returns" },
  { id: "care", label: "Disc care & responsibilities" },
  { id: "help", label: "Help & email support" },
];

export const questions: readonly FaqItem[] = [
  {
    id: "change-plan",
    topic: "subscriptions",
    question: "How do I change, cancel or pause my subscription?",
    paragraphs: [
      "Once you have an account, you can manage your subscription in “My Account” at the top right of the website.",
      "If you upgrade or downgrade, you will be charged the full amount of the new plan. Choovie recommends using your current plan fully before making a change.",
      "You can cancel your Choovie, LLC. subscription at any time. Termination of service will be effective at the end of the current billing cycle. No refunds will be provided for the remaining period of the subscription.",
    ],
    images: [
      { src: FAQ_ACCOUNT_CONTROLS, alt: "My Account subscription controls for changing or cancelling a plan" },
      { src: FAQ_ACCOUNT_DATES, alt: "My Account subscription dates for the current billing period" },
    ],
  },
  {
    id: "penny-charge",
    topic: "subscriptions",
    question: "Why does checkout show a $0.01 charge?",
    paragraphs: [
      "The $0.01 fee is a placeholder for processing. No payment will be taken. Disc rentals are $0.00 per line, and your card is not charged that placeholder.",
    ],
  },
  {
    id: "shipping-included",
    topic: "shipping",
    question: "Is shipping included in my subscription?",
    paragraphs: [
      "Shipping is included both ways on every subscription plan. Choovie, LLC. uses USPS Ground Advantage so every order is tracked.",
    ],
  },
  {
    id: "delivery-time",
    topic: "shipping",
    question: "How long does delivery take?",
    paragraphs: [
      "USPS Ground Advantage typically takes 2–4 business days after the label is created. Delivery dates depend on USPS and your address.",
    ],
  },
  {
    id: "when-ship",
    topic: "shipping",
    question: "When will my order ship?",
    paragraphs: [
      "Movies are shipped promptly upon availability, in batches based on your subscription plan’s order requirements. Choovie ships your full month’s order together after every order in that batch is placed.",
    ],
  },
  {
    id: "ship-from",
    topic: "shipping",
    question: "Where do rentals ship from?",
    paragraphs: [
      "Rentals ship from Choovie, LLC. in the United States. Labels are printed for the address on your account, and USPS Ground Advantage provides tracking on every order.",
    ],
  },
  {
    id: "packaging",
    topic: "shipping",
    question: "How are my discs packaged?",
    paragraphs: [
      "Your entire order ships in a 6x6x2 cardboard box. That same box is your return box. Place the return label over the delivery label and reseal it with the included tape strip.",
    ],
  },
  {
    id: "usps-delay",
    topic: "shipping",
    question: "What if USPS is delayed? Will I be charged a late fee?",
    paragraphs: [
      "There are no late fees. A USPS delay does not add a charge. Keep the discs while your subscription is active and return them in the same box when you are ready for the next batch.",
    ],
  },
  {
    id: "keep-rentals",
    topic: "rentals",
    question: "How long can I keep my rentals?",
    paragraphs: [
      "You can keep rented discs for as long as your subscription stays active. There is no due date and no late fee while the plan is current.",
    ],
  },
  {
    id: "next-order",
    topic: "rentals",
    question: "Can I place my next order before you receive my return?",
    paragraphs: [
      "Once you've placed your first order, go ahead and place your next one right away. You don't need to wait for Choovie to receive the return first. The full month's batch ships after every order in that batch is placed.",
    ],
  },
  {
    id: "lost-envelope",
    topic: "rentals",
    question: "What if I lose my return envelope?",
    paragraphs: [
      "The 6x6x2 shipping box is the return box, and it includes the return label and tape strip. If that box or label is lost, email customersupport@choovierentals.com before the discs are due back after cancellation so Choovie can help you return them.",
    ],
  },
  {
    id: "damaged-disc",
    topic: "care",
    question: "What if a disc arrives damaged or will not play?",
    paragraphs: [
      "Tell Choovie before you return a disc that arrives damaged or will not play. Returned media is inspected, including a playback scan with VSO software. If playback problems are found and you did not report them first, your account may be charged the replacement cost.",
    ],
  },
  {
    id: "renter-duties",
    topic: "care",
    question: "What are my responsibilities as a renter?",
    paragraphs: [
      "Handle discs with care and return them in the same condition as received, with only normal wear and tear. Cracks, deep scratches, and other damage that affects playback are not normal wear. After you cancel, return every outstanding disc within 30 days.",
    ],
  },
  {
    id: "which-emails",
    topic: "help",
    question: "Which order and return emails will I receive?",
    paragraphs: [
      "Choovie emails signup information after you register, and USPS tracking covers each shipment. Check the inbox and spam folder for the address on your account.",
    ],
  },
  {
    id: "no-reply",
    topic: "help",
    question: "Why have I not received a confirmation or reply?",
    paragraphs: [
      "Check the spam folder for the email address on your account. If the message is still missing, write to customersupport@choovierentals.com from that same address.",
    ],
  },
  {
    id: "call-choovie",
    topic: "help",
    question: "Can I call Choovie for help?",
    paragraphs: [
      "Choovie help is by email. Write to customersupport@choovierentals.com and include the email on your account so the reply reaches you.",
    ],
  },
];
