import type { Metadata } from "next";
import { CardStub } from "@/components/CardStub";
import { cards } from "@/lib/cards";

export const metadata: Metadata = { title: "Cart" };

export default function Page() {
  return <CardStub title="Cart" card={cards.cart.card} doneWhen={cards.cart.doneWhen} />;
}
