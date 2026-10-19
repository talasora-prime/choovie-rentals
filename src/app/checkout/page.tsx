import type { Metadata } from "next";
import { CardStub } from "@/components/CardStub";
import { cards } from "@/lib/cards";

export const metadata: Metadata = { title: "Checkout" };

export default function Page() {
  return <CardStub title="Checkout" card={cards.cart.card} doneWhen={cards.cart.doneWhen} />;
}
