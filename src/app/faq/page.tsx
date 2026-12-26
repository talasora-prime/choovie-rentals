import { JsonLd } from "@/components/JsonLd";
import { BoxFill } from "@/components/faq/BoxFill";
import { ContactForm } from "@/components/faq/ContactForm";
import { FaqBrowser } from "@/components/faq/FaqBrowser";
import { DocPage } from "@/components/legal/DocPage";
import type { ContactResult } from "@/lib/contact-fields";
import { answerText, faqGroups, faqItems } from "@/lib/faq";
import { RETURN_DAY } from "@/lib/rentals/rules";
import { faqJsonLd, pageMeta } from "@/lib/seo";

export const metadata = pageMeta({
  title: "FAQ",
  description: `Two orders fill a box, shipping is included both ways, and discs come back within ${RETURN_DAY} days. Answers about orders, returns and billing.`,
  path: "/faq",
});

const toc = [...faqGroups.map(({ id, label }) => ({ id, label })), { id: "contact", label: "Ask us" }];
const RESULTS: ContactResult[] = ["preview", "invalid", "limited", "failed"];

export default async function FaqRoute({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { q, contact } = await searchParams;
  return (
    <DocPage
      title="Questions and answers"
      intro={<p className="text-lg">Two orders fill one box. When both are in, we ship them together. The same box brings your discs back.</p>}
      toc={toc}
    >
      <JsonLd data={faqJsonLd(faqItems.map((item) => ({ question: item.question, answer: answerText(item) })))} />
      <BoxFill />
      <FaqBrowser initialQuery={typeof q === "string" ? q.slice(0, 100) : ""} />
      <ContactForm initialResult={RESULTS.find((result) => result === contact) ?? null} />
    </DocPage>
  );
}
