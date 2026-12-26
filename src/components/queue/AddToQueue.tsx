"use client";

import { Check, Plus } from "@/components/ui/marks";
import { useRouter } from "next/navigation";
import { lazy, Suspense, useState } from "react";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { FORMAT_LABEL, type DiscFormat, type DiscOption, type TitleCard } from "@/lib/catalog/types";
import { parseCatalogQuery } from "@/lib/catalog/url";
import { likedFormat, likeFormat, playerNote } from "./format-memory";
import { addAfterLogin, useQueue, type QueueAnswer } from "./QueueProvider";
import "./add-to-queue.css";

// Few people open it, so it is not part of every page with posters.
const FormatList = lazy(() => import("./FormatList"));

/** The format they like, also when its copies are out. Else the first on the shelf, in the order 4K, Blu-ray, 3D, DVD. All out: the first format. */
export function bestDisc(discs: readonly DiscOption[], liked: DiscFormat | null = null): DiscOption | null {
  return discs.find((disc) => disc.format === liked) ?? discs.find((disc) => disc.available > 0) ?? discs[0] ?? null;
}

/** Somebody who filtered the list on DVD wants the DVD, so the filter in the address bar goes first. */
function filteredDisc(discs: readonly DiscOption[]): DiscOption | null {
  const { formats } = parseCatalogQuery("all", { format: new URLSearchParams(window.location.search).get("format") ?? "" });
  return bestDisc(discs.filter((disc) => formats.includes(disc.format)), likedFormat());
}

type Props = {
  title: TitleCard;
  /** icon: the round button on a poster. button: a wide button with words, for the title page. */
  look?: "icon" | "button";
  /** Fixes the choice, for a page that has its own format picker. */
  format?: DiscFormat;
  /** Gold, when it is the one main action of the view. */
  primary?: boolean;
};

/**
 * One tap adds a disc: in the format the list is filtered on, else the format chosen last, else the best one on the shelf.
 * The message names it and offers the others. A second tap changes the format or takes the disc out again.
 */
export function AddToQueue({ title, look = "icon", format, primary = false }: Props) {
  const queue = useQueue();
  const toast = useToast();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const discs = format ? title.discs.filter((disc) => disc.format === format) : title.discs;
  if (discs.length === 0) return null;
  const name = title.discLabel ? `${title.name}, ${title.discLabel}` : title.name;
  const queued = discs.filter((disc) => queue.has(disc.discId));
  const inQueue = queued.length > 0;

  const stock = (disc: DiscOption) => (!title.comingSoon && disc.available === 0 ? ". All copies are out right now" : "");
  const others = (disc: DiscOption) => title.discs.filter((other) => other !== disc && !queue.has(other.discId));

  async function undo(change: Promise<QueueAnswer>, text: string) {
    const result = await change;
    toast(result.ok ? { text } : { text: result.error, tone: "bad" });
  }

  async function add(disc: DiscOption) {
    setBusy(true);
    const result = await queue.add(disc.discId);
    setBusy(false);
    if (!result.ok && result.code === "signed_out") {
      addAfterLogin({ discIds: [disc.discId], text: `${name} on ${FORMAT_LABEL[disc.format]} is in your queue` });
      return router.push(`/my-account?next=${encodeURIComponent(window.location.pathname + window.location.search)}`);
    }
    if (!result.ok) return toast({ text: result.error, tone: "bad" });
    if (result.added === false) return toast({ text: `${name} is already in your queue` });
    toast({
      text: `${name} on ${FORMAT_LABEL[disc.format]} is in your queue${stock(disc)}${playerNote(disc.format)}`,
      choices: { label: "Change to", items: others(disc).map((other) => ({ label: FORMAT_LABEL[other.format], run: () => void swap(disc, other) })) },
      action: { label: "Undo", run: () => void undo(queue.remove(disc.discId), `${name} is out of your queue`) },
    });
  }

  async function remove(disc: DiscOption) {
    const place = queue.ids.indexOf(disc.discId);
    setBusy(true);
    const result = await queue.remove(disc.discId);
    setBusy(false);
    if (!result.ok) return toast({ text: result.error, tone: "bad" });
    toast({ text: `${name} is out of your queue`, action: { label: "Undo", run: () => void undo(queue.add(disc.discId, place), `${name} is back in your queue`) } });
  }

  /** The other format takes the same place in the queue, and is the one we use from now on. */
  async function swap(from: DiscOption, to: DiscOption, liked: DiscFormat | null = to.format) {
    const before = likedFormat();
    setChoosing(false);
    setBusy(true);
    const result = await queue.swap(from.discId, to.discId);
    setBusy(false);
    if (!result.ok) return toast({ text: result.error, tone: "bad" });
    likeFormat(liked);
    toast({ text: `${name} is now in your queue on ${FORMAT_LABEL[to.format]}${stock(to)}${playerNote(to.format)}`, action: { label: "Undo", run: () => void swap(to, from, before) } });
  }

  function press() {
    if (busy) return;
    if (!inQueue) return void add(filteredDisc(discs) ?? bestDisc(discs, likedFormat())!);
    if (discs.length > 1) return setChoosing(true);
    void remove(queued[0]!);
  }

  const label = !inQueue ? `Add ${name} to your queue` : discs.length > 1 ? `${name} is in your queue. Change format or remove` : `Remove ${name} from your queue`;
  return (
    <>
      {look === "icon" ? (
        <button type="button" className="q-add" data-queued={inQueue || undefined} aria-label={label} aria-busy={busy || undefined} aria-disabled={busy || undefined} onClick={press}>
          {inQueue ? <Check aria-hidden="true" size={22} strokeWidth={2.6} /> : <Plus aria-hidden="true" size={24} strokeWidth={2.2} />}
        </button>
      ) : (
        <Button look={primary && !inQueue ? "primary" : "secondary"} busy={busy} onClick={press} icon={inQueue ? <Check aria-hidden="true" size={20} /> : <Plus aria-hidden="true" size={20} />}>
          {inQueue ? "In your queue" : "Add to queue"}
          <span className="sr-only">{inQueue ? (discs.length > 1 ? ". Change format or remove" : ". Tap to remove") : `: ${name}`}</span>
        </Button>
      )}
      {choosing ? (
        <Suspense fallback={null}>
          <FormatList
            open
            onClose={() => setChoosing(false)}
            name={name}
            options={discs.map((disc) => ({ discId: disc.discId, format: disc.format, inStock: disc.available > 0 }))}
            comingSoon={title.comingSoon}
            isQueued={queue.has}
            onPick={(option) => void swap(queued[0]!, discs.find((disc) => disc.discId === option.discId)!)}
            onRemove={() => { setChoosing(false); void remove(queued[0]!); }}
          />
        </Suspense>
      ) : null}
    </>
  );
}
