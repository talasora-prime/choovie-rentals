"use client";

import { ArrowUpToLine, ChevronDown, GripVertical, X } from "lucide-react";
import Link from "next/link";
import type { CSSProperties, KeyboardEvent, PointerEvent } from "react";
import { FormatMark, Poster } from "@/components/ui";
import { longDay } from "@/components/account/format";
import { FORMAT_LABEL } from "@/lib/catalog/types";
import { discName, type DiscView } from "@/lib/queue/disc-view";
import type { QueueRow } from "@/lib/queue/sections";

type Props = {
  row: QueueRow;
  total: number;
  style?: CSSProperties;
  dragged: boolean;
  onGrip: (event: PointerEvent<HTMLElement>) => void;
  onMove: (place: number) => void;
  onTop: () => void;
  onMenu: () => void;
  onRemove: () => void;
  /** Only for a title with more than one format. */
  onFormat?: () => void;
};

/** One disc of the queue. The handle drags, listens to the arrow keys, and opens the list of places when tapped. */
export function QueueItem({ row, total, style, dragged, onGrip, onMove, onTop, onMenu, onRemove, onFormat }: Props) {
  const { disc, place, skipped } = row;
  const name = discName(disc);
  function onKey(event: KeyboardEvent) {
    const to = { ArrowUp: place - 1, ArrowDown: place + 1, Home: 0, End: total - 1 }[event.key];
    if (to === undefined) return;
    event.preventDefault();
    onMove(to);
  }
  return (
    <li className="qb-row" data-row={disc.discId} data-dragged={dragged || undefined} data-skipped={skipped || undefined} style={style}>
      <button type="button" className="qb-grip" onPointerDown={onGrip} onKeyDown={onKey} onClick={onMenu} aria-label={`Move ${name}, number ${place + 1} of ${total}. Arrow keys move it.`}>
        <GripVertical aria-hidden="true" size={22} />
      </button>
      <Poster posterKey={disc.posterKey} color={disc.posterColor} alt="" sizes="52px" />
      <div className="qb-disc">
        <Link href={`/product/${disc.slug}`} prefetch={false}>{disc.name}</Link>
        <p>
          {onFormat ? (
            <button type="button" className="qb-format" onClick={onFormat} aria-label={`${name}: ${FORMAT_LABEL[disc.format]}. Change format`}><FormatMark format={disc.format} />Change<ChevronDown aria-hidden="true" size={16} /></button>
          ) : <FormatMark format={disc.format} />}
          {disc.discLabel ? <span>{disc.discLabel}</span> : null}
        </p>
        {disc.state === "ready" ? null : <p className="qb-note">{stateWords(disc)}</p>}
      </div>
      <div className="qb-tools">
        {place > 0 ? <button type="button" className="ui-icon-btn" onClick={onTop} aria-label={`Move ${name} to the top`} title="Move to top"><ArrowUpToLine aria-hidden="true" size={21} /></button> : null}
        <button type="button" className="ui-icon-btn" onClick={onRemove} aria-label={`Remove ${name}`} title="Remove"><X aria-hidden="true" size={21} /></button>
      </div>
    </li>
  );
}

/** Why a disc is passed over, in the words of docs/COPY.md. */
export function stateWords(disc: Pick<DiscView, "state" | "releaseDay">): string {
  if (disc.state === "out") return "Out of stock. We skip it until a copy comes back.";
  if (disc.state === "soon") return disc.releaseDay ? `Coming ${longDay(disc.releaseDay)}. We skip it until then.` : "Coming soon. We skip it until then.";
  if (disc.state === "gone") return "No longer in our catalog. You can remove it.";
  return "";
}
