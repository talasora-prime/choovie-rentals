import type { Metadata } from "next";
import { LegalPage } from "@/components/legal/LegalPage";
import { LegalSection, LegalText } from "@/components/legal/LegalSection";

export const metadata: Metadata = { title: "Terms and Conditions – Choovie Rentals" };
const sections = [
  { id: "account-registration", title: "Account Registration and Use", short: "Account Registration", body: ["By creating a Choovie, LLC. account, you agree to provide accurate and current information. You are responsible for maintaining the confidentiality of your account details and for all activities that occur under your account."] },
  { id: "rentals-and-returns", title: "Movie Rentals and Returns", short: "Rentals & Returns", body: [
    "Choovie, LLC. offers a curated selection of 4K UHD Blu-Rays and Blu-Rays. Upon subscribing, you can choose a subscription plan tailored to your movie-watching preferences. Your entire order will be shipped in a 6x6x2 cardboard box, which doubles as your return box for sending the discs back.",
    "Shipping is included, ensuring a seamless experience from delivery to return. Return rented movies promptly using the same box, placing the return label over the delivery label and resealing it with the included tape strip, to enjoy uninterrupted service." ] },
  { id: "plans-and-billing", title: "Subscription Plans and Billing", short: "Plans & Billing", body: ["Choose from our subscription plans that cater to different movie-watching needs. Subscription fees are billed monthly, and you have the flexibility to upgrade, downgrade or cancel your plan at any time. Please review our pricing page for detailed information on subscription plans and billing."] },
  { id: "movie-queue", title: "Movie Queue and Customization", short: "Queue & Customization", body: ["Enjoy the convenience of our movie queue feature, allowing you to prioritize and organize your movie choices. Based on your subscription plan, you can rent a specified number of movies per month. You can update your queue by using the “drag and drop” and “move to top” function on our Movie Queue page."] },
  { id: "handling-and-care", title: "Handling, Care, and Return of Rental Items", short: "Handling, Care & Return", body: [
    "Choovie, LLC. takes pride in offering high-quality discs to ensure the best viewing experience. We expect our customers to handle discs with care. Media should be returned in the same condition as received, with only normal wear and tear expected.",
    "“Normal wear and tear” does not include cracks, deep scratches, or any other damage that would impact playback. If a returned disc shows signs of excessive damage or playback issues, it will undergo a quality inspection, including a scan for playback errors using VSO Software. If the disc is found to have playback issues without being notified by the customer first, the customer may be held responsible for the cost of replacing the damaged disc." ] },
  { id: "damaged-discs", title: "Damaged Discs and Inspection", short: "Damaged Discs & Inspection", body: [
    "Choovie, LLC. performs quality inspections on all returned media to maintain a high standard of playback quality for all customers. If a disc shows damage beyond normal wear and tear, we will use VSO Inspector software to conduct a scan for playback errors and file damage.",
    "Should playback errors or damage be detected, we will notify you of the condition. Following this notification, your account may be charged for the replacement cost of the disc. Choovie will provide an invoice, including proof of replacement cost, with details on the charges. Charges for damaged items are final and are based on the replacement cost at the time of the assessment." ] },
  { id: "shipping-and-delivery", title: "Shipping and Delivery", short: "Shipping & Delivery", body: ["Movies are shipped promptly upon availability, in batches based on your subscription plan’s order requirements (see Subscription Plans and Billing). Choovie, LLC. uses a shipping tool to ensure labels are printed for your specific address. USPS Ground Advantage is utilized to ensure tracking on all orders."] },
  { id: "termination", title: "Termination of Service", body: ["You can cancel your Choovie, LLC. subscription at any time. Termination of service will be effective at the end of the current billing cycle. No refunds will be provided for the remaining period of the subscription."] },
  { id: "cancellation-returns", title: "Cancellation and Returns of Outstanding Orders", short: "Cancellation & Returns", body: ["If you cancel your subscription but still have outstanding orders, you are required to return all rented movies within 30 days from the date of cancellation. Failure to return the movies within this period may result in additional charges or legal action to recover the value of the unreturned items. Charges for outstanding returns are based on the replacement cost at the time of the 30 day grace period."] },
  { id: "user-conduct", title: "User Conduct", body: ["Choovie, LLC. promotes a positive and respectful community. Users are expected to engage in responsible and lawful conduct while using our service. Any violation of these terms may result in the termination of your Choovie, LLC. account."] },
  { id: "privacy-and-security", title: "Privacy and Data Security", short: "Privacy & Data Security", body: ["Your privacy is important to us. Choovie, LLC. follows strict privacy practices outlined in our Privacy Policy. We utilize industry-standard security measures to protect your personal information."] },
];

const toc = [
  ...sections.map((s, i) => ({
    id: s.id,
    label: `${i + 1}. ${s.title}`,
    shortLabel: "short" in s && s.short ? `${i + 1}. ${s.short}` : undefined,
  })),
  { id: "contact", label: "Direct Inquiries & Support", mobileHidden: true },
];

const GOLD_PHRASES = ["6x6x2 cardboard box"];

function withHighlights(text: string) {
  const pattern = new RegExp(`(${GOLD_PHRASES.join("|")})`);
  return text.split(pattern).map((part, i) =>
    GOLD_PHRASES.includes(part) ? (
      <span key={i} className="font-medium text-gold">
        {part}
      </span>
    ) : (
      part
    ),
  );
}

export default function TermsPage() {
  return (
    <LegalPage
      title="Terms & Conditions"
      crumb="Terms and Conditions"
      intro="Welcome to Choovie, LLC., your ultimate destination for an unparalleled cinematic experience. Please take a moment to familiarize yourself with our Terms and Conditions."
      toc={toc}
      help="Have specific inquiries regarding our subscriber terms or rental compliance?"
      backLabel="Back to top of terms"
      closing="By using Choovie, LLC., you agree to abide by these terms. We reserve the right to update or modify our Terms and Conditions. Stay informed by reviewing this page regularly. Thank you for choosing Choovie, LLC. — where every frame is a masterpiece."
    >
      {sections.map((s, i) => (
        <LegalSection key={s.id} id={s.id} n={i + 1} title={s.title}>
          <LegalText mobileOnly>
            {s.body.map((p) => (
              <p key={p.slice(0, 40)}>{withHighlights(p)}</p>
            ))}
          </LegalText>
        </LegalSection>
      ))}
    </LegalPage>
  );
}
