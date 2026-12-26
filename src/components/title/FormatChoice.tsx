"use client";

import { createContext, useContext, type ReactNode } from "react";
import { AddSeason } from "@/components/queue/AddSeason";
import { AddToQueue, bestDisc } from "@/components/queue/AddToQueue";
import { likeFormat, useLikedFormat } from "@/components/queue/format-memory";
import { fullName } from "@/components/site/format";
import { FormatMark } from "@/components/ui/FormatMark";
import { Spine } from "@/components/ui/Spine";
import { FORMAT_LABEL, type DiscFormat, type TitleCard } from "@/lib/catalog/types";

type Choice = { title: TitleCard; format: DiscFormat; pick: (format: DiscFormat) => void };
const Context = createContext<Choice | null>(null);
const useChoice = () => useContext(Context)!;

/** The format chosen on a title page: the case shows it on its spine, the button queues it. It starts with the one chosen last, here or elsewhere. */
export function FormatChoice({ title, children }: { title: TitleCard; children: ReactNode }) {
  const format = bestDisc(title.discs, useLikedFormat())?.format ?? "Blu-Ray";
  return <Context.Provider value={{ title, format, pick: likeFormat }}>{children}</Context.Provider>;
}

export function ChosenSpine() {
  const { title, format } = useChoice();
  return <Spine name={fullName(title)} format={format} color={title.posterColor} />;
}

export function ChosenAdd() {
  const { title, format } = useChoice();
  return <AddToQueue title={title} look="button" format={format} primary />;
}

/** The whole season in the chosen format, for who doesn't want to go disc by disc. */
export function ChosenSeason({ name, discs }: { name: string; discs: TitleCard[] }) {
  return <AddSeason name={name} discs={discs} format={useChoice().format} />;
}

/** Sticky on a phone, so the action is always there with the format it is about. */
export function ChosenBar() {
  const { title, format, pick } = useChoice();
  if (!title.discs.length) return null;
  return (
    <div className="title-dock">
      {title.discs.length > 1 ? (
        <select aria-label="Format" value={format} onChange={(event) => pick(event.target.value as DiscFormat)}>
          {title.discs.map((disc) => <option key={disc.format} value={disc.format}>{FORMAT_LABEL[disc.format]}</option>)}
        </select>
      ) : <span className="title-dock-one">{FORMAT_LABEL[format]}</span>}
      <ChosenAdd />
    </div>
  );
}

export function FormatPicker() {
  const { title, format, pick } = useChoice();
  if (!title.discs.length) return null;
  const out = !title.comingSoon && title.discs.find((disc) => disc.format === format)?.available === 0;
  return (
    <fieldset className="title-formats">
      <legend>{title.discs.length > 1 ? "Choose a format" : "Format"}</legend>
      {title.discs.map((disc) => (
        <label key={disc.format} data-on={disc.format === format || undefined}>
          <input type="radio" name="format" value={disc.format} checked={disc.format === format} onChange={() => pick(disc.format)} />
          <span className="title-format">
            <FormatMark format={disc.format} label />
            {disc.features.length ? <small>{disc.features.join(", ")}</small> : null}
          </span>
          <span className="title-stock" data-state={title.comingSoon ? "soon" : disc.available ? "in" : "out"}>{title.comingSoon ? "Coming soon" : disc.available ? "In stock" : "Out of stock"}</span>
        </label>
      ))}
      <p role="status">{out ? "All copies are out. Keep it in your queue and we'll have it when one comes back." : ""}</p>
    </fieldset>
  );
}
