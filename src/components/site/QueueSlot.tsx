import Link from "next/link";
import type { DiscFormat, TitleCard } from "@/lib/catalog/types";
import { fullName } from "./format";

/** Placeholder until Lane C's AddToQueue is on main: leads to the queue. */
export function QueueSlot({ title, look = "round" }: { title: TitleCard; look?: "round" | "text" | "main"; format?: DiscFormat }) {
  if (look === "round") return <Link href="/movie-que" prefetch={false} className="queue-round" aria-label={`Add ${fullName(title)} to queue`}>+</Link>;
  return <Link href="/movie-que" prefetch={false} className={look === "main" ? "ui-btn ui-btn-primary ui-btn-md ui-btn-block" : "ui-btn ui-btn-secondary ui-btn-sm"} aria-label={`Add ${fullName(title)} to queue`}>Add to queue</Link>;
}
