// The terms as published on choovierentals.com, last updated December 18, 2026. Legal text: never reword it here.
// src/test/legal.test.tsx compares every sentence with the saved original.
import type { LegalText } from "@/components/legal/LegalSections";

export const terms: LegalText = {
  updated: "Last updated: December 18, 2026. Sections 7, 9, 12 and 13 apply to orders shipped on or after January 1, 2027.",
  intro: ["Welcome to Choovie Rentals, LLC, your ultimate destination for an unparalleled cinematic experience. Please take a moment to familiarize yourself with our Terms and Conditions."],
  sections: [
    {
      id: "account-registration-and-use",
      title: "Account Registration and Use",
      body: [
        "By creating a Choovie Rentals, LLC account, you agree to provide accurate and current information. You are responsible for maintaining the confidentiality of your account details and for all activities that occur under your account.",
      ],
    },
    {
      id: "movie-rentals-and-returns",
      title: "Movie Rentals and Returns",
      body: [
        "Choovie Rentals, LLC offers a curated selection of 4K UHD Blu-Rays and Blu-Rays. Upon subscribing, you can choose a subscription plan tailored to your movie-watching preferences. Your entire order will be shipped in a 6x6x2 cardboard box, which doubles as your return box for sending the discs back. Shipping is included, ensuring a seamless experience from delivery to return. Starting January 1, 2027, return rented movies within 21 days of delivery (see section 12) using the same box, placing the return label over the delivery label and resealing it with the included tape strip, to enjoy uninterrupted service.",
      ],
      links: { "section 12": "#return-window" },
    },
    {
      id: "plans-and-billing",
      title: "Subscription Plans and Billing",
      body: [
        "Choose from our subscription plans that cater to different movie-watching needs. Subscription fees are billed monthly, and you have the flexibility to upgrade, downgrade or cancel your plan at any time. Please review our pricing page for detailed information on subscription plans and billing.",
      ],
      links: { "pricing page": "/subscribe" },
    },
    {
      id: "movie-queue-and-customization",
      title: "Movie Queue and Customization",
      body: [
        "Enjoy the convenience of our movie queue feature, allowing you to prioritize and organize your movie choices. Based on your subscription plan, you can rent a specified number of movies per month. You can update your queue by using the “drag and drop” and “move to top” function on our Movie Queue page.",
      ],
      links: { "Movie Queue page": "/movie-que" },
    },
    {
      id: "handling-care-and-return-of-rental-items",
      title: "Handling, Care, and Return of Rental Items",
      body: [
        "Choovie Rentals, LLC takes pride in offering high-quality discs to ensure the best viewing experience. We expect our customers to handle discs with care. Media should be returned in the same condition as received, with only normal wear and tear expected. “Normal wear and tear” does not include cracks, deep scratches, or any other damage that would impact playback. If a returned disc shows signs of excessive damage or playback issues, it will undergo a quality inspection, including a scan for playback errors using VSO Software. If the disc is found to have playback issues without being notified by the customer first, the customer may be held responsible for the cost of replacing the damaged disc.",
      ],
    },
    {
      id: "damaged-discs",
      title: "Damaged Discs and Inspection",
      body: [
        "Choovie Rentals, LLC performs quality inspections on all returned media to maintain a high standard of playback quality for all customers. If a disc shows damage beyond normal wear and tear, we will use VSO Inspector software to conduct a scan for playback errors and file damage. Should playback errors or damage be detected, we will notify you of the condition. Following this notification, your account may be charged for the replacement cost of the disc. Choovie will provide an invoice, including proof of replacement cost, with details on the charges. Charges for damaged items are final and are based on the replacement cost at the time of the assessment.",
      ],
    },
    {
      id: "shipping-and-delivery",
      title: "Shipping and Delivery",
      body: [
        "Your plan sets how many discs you can order per order and per month. Orders are combined and shipped together in one box once the required orders are placed, as described on the Subscribe page. You may ask us to ship a single order by contacting customer support. Orders ship Monday through Friday, excluding postal holidays, via USPS Ground Advantage with tracking, or Priority Mail where offered. Shipping is included in your subscription. Your next box becomes available once your returned discs are received and checked in and your new month’s orders are available. Infinite Cinema Pass members may place all 4 monthly orders at once or 2 at a time, shipped as 2 boxes, with no more than 4 orders out at a time.",
      ],
      links: { "Subscribe page": "/subscribe" },
    },
    {
      id: "termination-of-service",
      title: "Termination of Service",
      body: [
        "You can cancel your Choovie Rentals, LLC subscription at any time. Termination of service will be effective at the end of the current billing cycle. No refunds will be provided for the remaining period of the subscription.",
      ],
    },
    {
      id: "cancellation-and-returns-of-outstanding-orders",
      title: "Cancellation and Returns of Outstanding Orders",
      body: [
        "If you cancel your subscription with discs still out, you must return them under the return window in section 12. The charges in section 12 apply to any discs not returned.",
      ],
      links: { "section 12": "#return-window" },
    },
    {
      id: "user-conduct",
      title: "User Conduct",
      body: [
        "Choovie Rentals, LLC promotes a positive and respectful community. Users are expected to engage in responsible and lawful conduct while using our service. Any violation of these terms may result in the termination of your Choovie Rentals, LLC account.",
      ],
    },
    {
      id: "privacy-and-data-security",
      title: "Privacy and Data Security",
      body: [
        "Your privacy is important to us. Choovie Rentals, LLC follows strict privacy practices outlined in our Privacy Policy. We utilize industry-standard security measures to protect your personal information.",
      ],
      links: { "Privacy Policy": "/privacy-policy" },
    },
    {
      id: "return-window",
      title: "Return Window and Late Returns",
      body: [
        "For orders shipped on or after January 1, 2027, rentals must be mailed back within 21 days after USPS confirms delivery (the “return date”). As a courtesy, we will email you a reminder 5 days before your return date; not receiving the reminder does not change your return date. You are responsible for returning discs with a valid return label. If you need more time or a new label, contact us before your return date; a new label for returns mailed after your original label expires costs $7.00.",
        "If discs are not returned by the return date:",
        "(a) new shipments pause until USPS scans your return package;",
        "(b) if no USPS scan is recorded by day 28 after delivery, we will email a new return label and charge a $7.00 replacement label fee;",
        "(c) discs not received by day 60 after delivery are considered purchased, and we will charge the current replacement cost of each disc, determined at the time of the charge.",
        "Discs mailed with an expired label may be charged any postage due. If discs mailed with an expired label are lost or not delivered to Choovie’s PO Box, we may charge the current replacement cost of each disc.",
        "We will email you before any charge. These terms also apply to discs outstanding after cancellation.",
        "Orders shipped before January 1, 2027 follow the policy in effect when they shipped.",
      ],
    },
    {
      id: "authorized-charges",
      title: "Authorized Charges",
      body: [
        "By subscribing, you authorize Choovie Rentals, LLC to charge your payment method on file for the replacement label fee, unreturned-disc charges and damaged-disc charges described above.",
      ],
    },
  ],
  closing: [
    "By using Choovie Rentals, LLC, you agree to abide by these terms. We reserve the right to update or modify our Terms and Conditions. Stay informed by reviewing this page regularly.",
    "Thank you for choosing Choovie Rentals, LLC — where every frame is a masterpiece.",
  ],
};
