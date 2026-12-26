"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { AddToQueue } from "@/components/queue/AddToQueue";
import { useQueue } from "@/components/queue/QueueProvider";
import { BoxTray, ButtonLink, PosterCard } from "@/components/ui";
import type { TitleCard } from "@/lib/catalog/types";
import type { DiscView } from "@/lib/queue/disc-view";

/** The first order fills while you pick. `queue` holds the discs that were chosen before the plan. */
export function FillOrder({ titles, queue, size }: { titles: TitleCard[]; queue: DiscView[]; size: number }) {
  const { ids, ready, refresh } = useQueue();
  // The login happened on the page before, so the queue is read again here.
  useEffect(() => void refresh(), [refresh]);

  const known = new Map([
    ...titles.flatMap(({ name, posterKey, posterColor, discs }) => discs.map(({ discId, format }) => [discId, { name, posterKey, posterColor, format }] as const)),
    ...queue.map(({ discId, name, posterKey, posterColor, format }) => [discId, { name, posterKey, posterColor, format }] as const),
  ]);
  const first = ids.slice(0, size);
  // Discs picked before the login arrive after this page was made: ask once for their names and posters.
  const router = useRouter();
  const asked = useRef(false);
  const unknown = first.some((id) => !known.has(id));
  useEffect(() => {
    if (!unknown || asked.current) return;
    asked.current = true;
    router.refresh();
  }, [unknown, router]);
  const discs = first.map((id) => {
    const found = known.get(id);
    return found ? { key: id, ...found } : { key: id, name: "In your queue", format: "Blu-Ray" as const, posterKey: null, posterColor: null };
  });
  const missing = Math.max(0, size - ids.length);
  const word = (n: number) => (n === 1 ? "disc" : "discs");
  return (
    <div className="wl-fill">
      <div className="wl-box"><BoxTray label="Your first order" orders={[{ title: "Order 1", size, discs, note: `${discs.length} of ${size}` }]} /></div>
      <h2 className="ui-h2 wl-title">{queue.length > 0 ? "Pick more discs" : "Pick your first discs"}</h2>
      {/* Stays in sight while you scroll through the posters. */}
      <div className="wl-next">
        <p aria-live="polite">{!ready ? "Reading your queue" : missing === 0 ? "You have enough discs for order 1." : ids.length === 0 ? `Order 1 needs ${size} discs.` : `Add ${missing} more ${word(missing)} for order 1.`}</p>
        <ButtonLink href="/movie-que" size="sm" look={ready && missing === 0 ? "primary" : "secondary"}>Open queue</ButtonLink>
      </div>
      <p className="pl-small">The plus adds the format you chose last. At first that is 4K UHD when it is on the shelf, and it needs a 4K player. Tap the check mark to change the format.</p>
      <div className="ui-grid">
        {titles.map((title, index) => (
          <PosterCard key={title.id} title={title} sizes="(max-width: 480px) 46vw, 200px" priority={index < 4} action={<AddToQueue title={title} />} note={title.discs.every((disc) => disc.available === 0) ? "All copies are out" : undefined} />
        ))}
      </div>
      <p className="wl-more"><ButtonLink href="/product-type/movies">Browse all movies</ButtonLink><ButtonLink href="/product-type/tv-shows" look="quiet">Browse shows</ButtonLink></p>
    </div>
  );
}
