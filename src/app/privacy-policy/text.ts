// The privacy policy as published on choovierentals.com, last updated December 18, 2026. Legal text: never reword it here.
// src/test/legal.test.tsx compares every sentence with the saved original.
import type { LegalText } from "@/components/legal/LegalSections";

export const privacy: LegalText = {
  updated: "Last updated: December 18, 2026",
  intro: ["Welcome to Choovie Rentals, LLC, where your cinematic experience is our priority. This Privacy Policy outlines how we collect, use, and protect your information. By using Choovie Rentals, LLC, you consent to the practices described in this policy."],
  sections: [
    {
      id: "information-we-collect",
      title: "Information We Collect",
      body: [
        "Account Information: When you create a Choovie Rentals, LLC account, we collect your name, email address, and other relevant details to provide you with our services.",
        "Payment Information: To facilitate subscriptions, we collect payment information, including credit card details, which is securely processed through our payment partners.",
        "Movie Preferences: We gather information about your movie preferences and queue to enhance your Choovie Rentals, LLC experience.",
        "Cookies: We use cookies to keep you signed in, remember your queue and measure site traffic.",
      ],
    },
    {
      id: "how-we-use-your-information",
      title: "How We Use Your Information",
      body: [
        "Service Delivery: We use your information to provide you with our movie rental services, process payments, and ensure the functionality of Choovie Rentals, LLC.",
        "Personalization: Understanding your movie preferences helps us tailor recommendations and optimize your Choovie Rentals, LLC experience.",
        "Communication: We may use your contact information to send service-related updates, promotional offers, or important notices. You can opt out of promotional communications.",
      ],
    },
    {
      id: "information-sharing",
      title: "Information Sharing",
      body: [
        "Third-Party Partners: We share the information needed to process payments with Stripe, host our site with Cloudways, and ship your discs with ShipStation and USPS.",
        "Legal Compliance: We may disclose your information if required by law, legal process, or government authorities.",
      ],
    },
    {
      id: "data-security",
      title: "Data Security",
      body: [
        "Secure Transactions: Choovie Rentals, LLC employs industry-standard security measures to protect your personal and financial information during transactions.",
        "User Authentication: Your Choovie Rentals, LLC account is protected by a password. Please ensure the confidentiality of your login credentials.",
      ],
    },
    {
      id: "user-controls-and-choices",
      title: "User Controls and Choices",
      body: [
        "Account Settings: You can access and update your account information and preferences through Choovie Rentals, LLC’s user interface.",
        "Communication Preferences: You have the option to manage your communication preferences, including opting out of promotional emails.",
      ],
    },
    {
      id: "childrens-privacy",
      title: "Children’s Privacy",
      body: [
        "Choovie Rentals, LLC is intended for a general audience and is not directed towards anyone under the age of 18. We do not knowingly collect personal information from children.",
      ],
    },
    {
      id: "policy-changes",
      title: "Policy Changes",
      body: [
        "We may update this Privacy Policy to reflect changes in our practices. We encourage you to review this policy periodically for any updates.",
      ],
    },
  ],
  closing: [
    "By using Choovie Rentals, LLC, you acknowledge and agree to the terms outlined in this Privacy Policy. If you have any questions or concerns, please email customersupport@choovierentals.com or write to us at the following address.",
    "Choovie Rentals, LLC\nPO Box 510740\nMilwaukee, WI 53203-0133",
    "Thank you for choosing Choovie Rentals, LLC — where every frame is a masterpiece.",
  ],
};
