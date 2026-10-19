import type { Metadata } from "next";
import { CardStub } from "@/components/CardStub";
import { cards } from "@/lib/cards";

export const metadata: Metadata = { title: "Terms and Conditions" };

export default function Page() {
  return <CardStub title="Terms and Conditions" card={cards.legal.card} doneWhen={cards.legal.doneWhen} />;
}
