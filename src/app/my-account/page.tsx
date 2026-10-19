import type { Metadata } from "next";
import { CardStub } from "@/components/CardStub";
import { cards } from "@/lib/cards";

export const metadata: Metadata = { title: "My account" };

export default function Page() {
  return <CardStub title="My account" card={cards.account.card} doneWhen={cards.account.doneWhen} />;
}
