import type { Metadata } from "next";
import { CardStub } from "@/components/CardStub";
import { cards } from "@/lib/cards";

export const metadata: Metadata = { title: "Shows" };

export default function Page() {
  return <CardStub title="Shows" card={cards.shows.card} doneWhen={cards.shows.doneWhen} later />;
}
