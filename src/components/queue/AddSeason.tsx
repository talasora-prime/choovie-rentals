"use client";

import { Check, Plus } from "@/components/ui/marks";
import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { Button } from "@/components/ui/Button";
import { catchFocus } from "@/components/ui/focus";
import { useToast } from "@/components/ui/Toast";
import { FORMAT_LABEL, FORMATS, type DiscFormat, type TitleCard } from "@/lib/catalog/types";
import { likedFormat, playerNote } from "./format-memory";
import { addAfterLogin, useQueue } from "./QueueProvider";
import "./add-to-queue.css";

const count = (n: number, word = "disc") => `${n} ${word}${n === 1 ? "" : "s"}`;

/** The wanted format if one of these discs has it, else the one most of them have. On a tie the first of 4K, Blu-ray, 3D, DVD. */
export function seasonFormat(discs: readonly TitleCard[], wanted: (DiscFormat | null | undefined)[]): DiscFormat | null {
  const have = (format: DiscFormat) => discs.filter((title) => title.discs.some((disc) => disc.format === format)).length;
  const most = FORMATS.reduce((best, format) => (have(format) > have(best) ? format : best), FORMATS[0]);
  return wanted.find((format): format is DiscFormat => Boolean(format && have(format))) ?? (have(most) ? most : null);
}

/** All discs of a season with one tap, in one format, and one Undo. Discs that are queued in any format are left alone. */
export function AddSeason({ name, discs, format }: { /** "Fallout, Season 2" */ name: string; discs: TitleCard[]; format?: DiscFormat }) {
  const queue = useQueue();
  const toast = useToast();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  /** The button and the words that take its place: the focus goes from one to the other. */
  const id = useId();
  const all = discs.filter((title) => title.discs.length > 0);
  const left = all.filter((title) => !title.discs.some((disc) => queue.has(disc.discId)));
  if (all.length < 2) return null;
  if (left.length === 0) return <p id={id} className="q-season"><Check aria-hidden="true" size={20} />{all.length === 2 ? "Both" : `All ${all.length}`} discs are in your queue</p>;

  async function undo(added: string[]) {
    const result = await queue.removeAll(added);
    catchFocus(`#${id}`);
    toast(result.ok ? { text: `${name}: ${added.length} ${added.length === 1 ? "disc is" : "discs are"} out of your queue` } : { text: result.error, tone: "bad" });
  }

  async function add() {
    const pick = seasonFormat(left, [format, likedFormat()]);
    if (!pick) return;
    const discIds = left.flatMap((title) => title.discs.find((disc) => disc.format === pick)?.discId ?? []);
    const missing = left.length - discIds.length;
    const before = all.length - left.length;
    const text = [
      `${name}: ${count(discIds.length)} on ${FORMAT_LABEL[pick]} ${discIds.length === 1 ? "is" : "are"} in your queue`,
      before > 0 ? `. ${before === 1 ? "1 was" : `${before} were`} there already` : "",
      missing > 0 ? `. ${count(missing)} ${missing === 1 ? "doesn't" : "don't"} come on ${FORMAT_LABEL[pick]}` : "",
    ].join("");
    setBusy(true);
    const result = await queue.addAll(discIds);
    setBusy(false);
    if (!result.ok && result.code === "signed_out") {
      addAfterLogin({ discIds, text });
      return router.push(`/my-account?next=${encodeURIComponent(window.location.pathname + window.location.search)}`);
    }
    if (!result.ok) return toast({ text: result.error, tone: "bad" });
    catchFocus(`#${id}`);
    const added = Array.isArray(result.added) ? result.added : [];
    toast({ text: text + playerNote(pick), action: added.length > 0 ? { label: "Undo", run: () => void undo(added) } : undefined });
  }

  return (
    <Button id={id} busy={busy} onClick={() => void add()} icon={<Plus aria-hidden="true" size={20} />}>
      {left.length < all.length ? `Add the other ${left.length === 1 ? "disc" : count(left.length)}` : all.length === 2 ? "Add both discs" : `Add all ${all.length} discs`}
      <span className="sr-only">: {name}</span>
    </Button>
  );
}
