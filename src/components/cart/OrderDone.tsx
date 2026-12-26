"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { useToast } from "@/components/ui";
import { useQueue } from "@/components/queue/QueueProvider";

/** The ordered discs left the queue and the cart: the numbers in the header and older copies of pages must follow.
 * An "Undo" from before the order has nothing left to undo. */
export function OrderDone() {
  const { refresh } = useQueue();
  const router = useRouter();
  const toast = useToast();
  const done = useRef(false);
  useEffect(() => {
    if (done.current) return;
    done.current = true;
    toast(null);
    void refresh();
    router.refresh();
  }, [refresh, router, toast]);
  return null;
}
