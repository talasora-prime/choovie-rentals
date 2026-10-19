import type { Metadata } from "next";
import { CardStub } from "@/components/CardStub";
import { cards } from "@/lib/cards";

export const metadata: Metadata = { title: "Movie Queue" };

export default function Page() {
  return <CardStub title="Movie Queue" card={cards.queue.card} doneWhen={cards.queue.doneWhen} />;
}
