import { LegalPage } from "@/components/legal/LegalSections";
import { pageMeta } from "@/lib/seo";
import { terms } from "./text";

export const metadata = pageMeta({
  title: "Terms and Conditions",
  description: "The agreement between you and Choovie Rentals, LLC: plans, billing, shipping, returns, damaged discs and charges.",
  path: "/terms-and-conditions",
});

export default function TermsPage() {
  return <LegalPage title="Terms and Conditions" text={terms} />;
}
