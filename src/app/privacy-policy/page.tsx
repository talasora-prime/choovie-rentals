import type { Metadata } from "next";
import { LegalPage } from "@/components/legal/LegalPage";
import { LegalSection, LegalList, LegalRow, LegalText } from "@/components/legal/LegalSection";

export const metadata: Metadata = { title: "Privacy Policy – Choovie Rentals" };

const toc = [
  { id: "information-we-collect", label: "1. Information We Collect" },
  { id: "how-we-use-information", label: "2. How We Use Information", shortLabel: "2. How We Use Info" },
  { id: "information-sharing", label: "3. Information Sharing", shortLabel: "3. Sharing" },
  { id: "data-security", label: "4. Data Security", shortLabel: "4. Security" },
  { id: "user-controls", label: "5. User Controls and Choices", shortLabel: "5. Controls" },
  { id: "childrens-privacy", label: "6. Children’s Privacy", shortLabel: "6. Children" },
  { id: "policy-changes", label: "7. Policy Changes" },
  { id: "contact", label: "Direct Inquiries & Support", mobileHidden: true },
];

export default function PrivacyPolicyPage() {
  return (
    <LegalPage
      title="Privacy Policy"
      crumb="Privacy Policy"
      intro="Welcome to Choovie, LLC. where your cinematic experience is our priority. This Privacy Policy outlines how we collect, use, and protect your information. By using Choovie, LLC. you consent to the practices described in this policy."
      toc={toc}
      help="Have specific data requests or questions regarding our subscriber terms?"
      backLabel="Back to top of policy"
      closing="By using Choovie, LLC. you acknowledge and agree to the terms outlined in this Privacy Policy. If you have any questions or concerns, please contact us at customersupport@choovierentals.com. Thank you for choosing Choovie, LLC. — where every frame is a masterpiece."
    >
      <LegalSection id="information-we-collect" n={1} title="Information We Collect">
        <LegalList>
          <LegalRow label="Account Information">When you create a Choovie, LLC. account, we collect your name, email address, and other relevant details to provide you with our services.</LegalRow>
          <LegalRow label="Payment Information">To facilitate subscriptions, we collect payment information, including credit card details, which is securely processed through our payment partners.</LegalRow>
          <LegalRow label="Movie Preferences">We gather information about your movie preferences and queue to enhance your Choovie, LLC. experience.</LegalRow>
        </LegalList>
      </LegalSection>

      <LegalSection id="how-we-use-information" n={2} title="How We Use Your Information">
        <LegalList>
          <LegalRow label="Service Delivery">We use your information to provide you with our movie rental services, process payments, and ensure the functionality of Choovie, LLC.</LegalRow>
          <LegalRow label="Personalization">Understanding your movie preferences helps us tailor recommendations and optimize your Choovie, LLC. experience.</LegalRow>
          <LegalRow label="Communication">We may use your contact information to send service-related updates, promotional offers, or important notices. You can opt out of promotional communications.</LegalRow>
        </LegalList>
      </LegalSection>

      <LegalSection id="information-sharing" n={3} title="Information Sharing">
        <LegalList>
          <LegalRow label="Third-Party Partners">Choovie, LLC. may share necessary information with trusted third-party partners, such as payment processors and shipping services, to fulfill your orders and provide seamless service.</LegalRow>
          <LegalRow label="Legal Compliance">We may disclose your information if required by law, legal process, or government authorities.</LegalRow>
        </LegalList>
      </LegalSection>

      <LegalSection id="data-security" n={4} title="Data Security">
        <LegalList>
          <LegalRow label="Secure Transactions">Choovie, LLC. employs industry-standard security measures to protect your personal and financial information during transactions.</LegalRow>
          <LegalRow label="User Authentication">Your Choovie, LLC. account is protected by a password. Please ensure the confidentiality of your login credentials.</LegalRow>
        </LegalList>
      </LegalSection>

      <LegalSection id="user-controls" n={5} title="User Controls and Choices">
        <LegalList>
          <LegalRow label="Account Settings">You can access and update your account information and preferences through Choovie, LLC.’s user interface.</LegalRow>
          <LegalRow label="Communication Preferences">You have the option to manage your communication preferences, including opting out of promotional emails.</LegalRow>
        </LegalList>
      </LegalSection>

      <LegalSection id="childrens-privacy" n={6} title="Children’s Privacy">
        <LegalText>
          <p>Choovie, LLC. is intended for a general audience and is not directed towards anyone under the age of 18. We do not knowingly collect personal information from children.</p>
        </LegalText>
      </LegalSection>

      <LegalSection id="policy-changes" n={7} title="Policy Changes">
        <LegalText>
          <p>We may update this Privacy Policy to reflect changes in our practices. We encourage you to review this policy periodically for any updates.</p>
        </LegalText>
      </LegalSection>
    </LegalPage>
  );
}
