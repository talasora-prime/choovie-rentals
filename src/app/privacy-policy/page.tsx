import { LegalPage } from "@/components/legal/LegalSections";
import { pageMeta } from "@/lib/seo";
import { privacy } from "./text";

export const metadata = pageMeta({
  title: "Privacy Policy",
  description: "What Choovie Rentals, LLC collects, how it is used, who it is shared with, and the choices you have.",
  path: "/privacy-policy",
});

export default function PrivacyPolicyPage() {
  return <LegalPage title="Privacy Policy" text={privacy} />;
}
