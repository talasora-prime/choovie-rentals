"use client";

import { useId, useLayoutEffect, useRef, useState } from "react";
import { QueuePoster } from "./QueuePoster";
import type { CatalogChoice, QueueRow } from "./types";

export function TitleDetailsDialog({
  title,
  queued,
  open,
  onClose,
  onAdd,
}: {
  title: CatalogChoice | null;
  queued: QueueRow[];
  open: boolean;
  onClose: () => void;
  onAdd: (slug: string, format: CatalogChoice["formats"][number]) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const label = useId();
  const [format, setFormat] = useState("");
  const available = title?.formats ?? [];
  const chosen = (available.includes(format as CatalogChoice["formats"][number]) ? format : available[0] ?? "") as CatalogChoice["formats"][number];
  const taken = !!title && queued.some((item) => item.slug === title.slug && item.format === chosen);

  useLayoutEffect(() => {
    const node = dialog.current;
    if (!node) return;
    if (open && title && !node.open) node.showModal();
    if ((!open || !title) && node.open) node.close();
  }, [open, title]);

  if (!title) return null;

  const kind = title.kind === "show" ? "Show" : "Movie";
  const genres = title.genres?.filter(Boolean) ?? [];

  return (
    <dialog
      ref={dialog}
      aria-labelledby={label}
      className="m-auto w-[min(543px,calc(100%-2rem))] rounded-md border border-line bg-navy p-4 text-white backdrop:bg-black/70"
      onClose={onClose}
    >
      <div className="mb-4 flex items-center justify-between gap-3">
        <p className="text-sm text-muted">Catalog preview</p>
        <button type="button" className="grid size-11 place-items-center rounded-[4px] text-gold" onClick={onClose} aria-label="Close">
          ×
        </button>
      </div>
      <div className="grid gap-4 sm:grid-cols-[160px_minmax(0,1fr)]">
        <QueuePoster item={{ name: title.name, poster: title.poster, posterSrc: title.posterSrc }} className="h-[210px] w-[140px] sm:h-[240px] sm:w-[160px]" />
        <div className="grid content-start gap-2">
          <p className="text-sm text-muted">{kind}</p>
          <h2 id={label} className="text-2xl">
            {title.name} ({title.year})
          </h2>
          {genres.length > 0 ? <p className="text-sm text-gold">{genres.join(" / ")}</p> : null}
          <p className="text-sm text-muted">{[title.runtime, title.rating].filter(Boolean).join(" · ")}</p>
          {title.formats.length > 0 ? <p className="text-sm text-muted">{title.formats.join(", ")}</p> : null}
        </div>
      </div>
      {title.synopsis ? <p className="mt-4 text-sm leading-6 text-white/90">{title.synopsis}</p> : null}
      {title.formats.length > 1 ? (
        <label className="mt-4 block text-sm text-muted">
          <span className="sr-only">Format for {title.name}</span>
          <select
            className="mt-1 h-11 w-full rounded-[4px] border border-line bg-night px-2 text-white"
            value={chosen}
            onChange={(event) => setFormat(event.target.value)}
          >
            {title.formats.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      {taken ? <p className="mt-4 text-sm text-gold">Already in your queue</p> : null}
      <button type="button" className="btn mt-4 w-full justify-center" disabled={!chosen || taken} onClick={() => onAdd(title.slug, chosen)}>
        Add to Movie Queue
      </button>
    </dialog>
  );
}
