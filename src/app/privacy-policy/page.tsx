import type { Metadata } from "next";
import { CardStub } from "@/components/CardStub";
import { cards } from "@/lib/cards";

export const metadata: Metadata = { title: "Privacy Policy" };

export default function Page() {
  return <CardStub title="Privacy Policy" card={cards.legal.card} doneWhen={cards.legal.doneWhen} />;
}
