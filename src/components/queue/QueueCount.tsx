"use client";

import { plural } from "@/components/account/format";
import { useQueue } from "./QueueProvider";

/** "14 discs" beside the title. Follows every add and remove, like the number in the header. */
export function QueueCount({ count }: { /** From the server, until the browser knows the queue. */ count: number }) {
  const { ready, ids } = useQueue();
  const now = ready ? ids.length : count;
  return now > 0 ? <p>{plural(now, "disc")}</p> : null;
}
