"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { useQueue } from "@/components/queue/QueueProvider";

/** The ordered discs left the queue and the cart: the numbers in the header and older copies of pages must follow. */
export function OrderDone() {
  const { refresh } = useQueue();
  const router = useRouter();
  const done = useRef(false);
  useEffect(() => {
    if (done.current) return;
    done.current = true;
    void refresh();
    router.refresh();
  }, [refresh, router]);
  return null;
}
