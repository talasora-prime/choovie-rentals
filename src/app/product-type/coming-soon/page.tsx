import type { Metadata } from "next";
import { CardStub } from "@/components/CardStub";
import { cards } from "@/lib/cards";

export const metadata: Metadata = { title: "Coming Soon" };

export default function Page() {
  return <CardStub title="Coming Soon" card={cards.comingSoon.card} doneWhen={cards.comingSoon.doneWhen} later />;
}
