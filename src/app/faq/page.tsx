import type { Metadata } from "next";
import { CardStub } from "@/components/CardStub";
import { cards } from "@/lib/cards";

export const metadata: Metadata = { title: "FAQ" };

export default function Page() {
  return <CardStub title="FAQ" card={cards.faq.card} doneWhen={cards.faq.doneWhen} later />;
}
