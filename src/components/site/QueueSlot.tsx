import { AddToQueue } from "@/components/queue/AddToQueue";
import type { TitleCard } from "@/lib/catalog/types";

/** Add to queue next to a poster. The browser gets only what the button needs, so a long list stays light. */
export function QueueSlot({ title, look = "icon" }: { title: TitleCard; look?: "icon" | "button" }) {
  return <AddToQueue look={look} title={{ ...title, synopsis: null }} />;
}
