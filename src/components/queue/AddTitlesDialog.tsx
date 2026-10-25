"use client";

import { useId, useLayoutEffect, useRef, useState } from "react";
import { QueuePoster } from "./QueuePoster";
import type { CatalogChoice, QueueRow } from "./types";

export function AddTitlesDialog({
  catalog,
  queued,
  open,
  onClose,
  onAdd,
  onDetails,
}: {
  catalog: CatalogChoice[];
  queued: QueueRow[];
  open: boolean;
  onClose: () => void;
  onAdd: (slug: string, format: CatalogChoice["formats"][number]) => void;
  onDetails: (slug: string) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const label = useId();
  const [formats, setFormats] = useState<Record<string, string>>({});

  useLayoutEffect(() => {
    const node = dialog.current;
    if (!node) return;
    if (open && !node.open) node.showModal();
    if (!open && node.open) node.close();
  }, [open]);

  return (
    <dialog
      ref={dialog}
      aria-labelledby={label}
      className="m-auto max-h-[min(860px,calc(100%-2rem))] w-[min(720px,calc(100%-2rem))] overflow-hidden rounded-md border border-line bg-navy p-4 text-white backdrop:bg-black/70 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      onClose={onClose}
    >
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 id={label} className="font-display text-xl">
          Add movies & shows
        </h2>
        <button type="button" className="grid h-11 w-11 place-items-center rounded-[4px] border border-line" onClick={onClose} aria-label="Close">
          ×
        </button>
      </div>
      <ul className="grid max-h-[70vh] gap-3 overflow-y-auto [scrollbar-width:none] sm:grid-cols-2 [&::-webkit-scrollbar]:hidden">
        {catalog.filter((title) => title.formats.length > 0).map((title) => {
          const chosen = (formats[title.slug] ?? title.formats[0] ?? "") as CatalogChoice["formats"][number];
          const taken = queued.some((item) => item.slug === title.slug && item.format === chosen);
          return (
            <li key={title.slug} className="grid gap-3 rounded-md border border-line p-3">
              <div className="flex min-w-0 gap-3">
                <QueuePoster item={{ name: title.name, poster: title.poster, posterSrc: title.posterSrc }} className="h-[108px] w-[72px] shrink-0" />
                <div className="min-w-0">
                  <p className="font-semibold">
                    {title.name} <span className="font-normal text-muted">({title.year})</span>
                  </p>
                  <p className="text-sm text-muted">
                    {[title.kind === "show" ? "Show" : "Movie", title.formats.join(", ")].filter(Boolean).join(" · ")}
                  </p>
                </div>
              </div>
              {title.formats.length > 1 ? (
                <label className="text-sm text-muted">
                  <span className="sr-only">Format for {title.name}</span>
                  <select
                    className="h-11 w-full rounded-[4px] border border-line bg-night px-2 text-white"
                    value={chosen}
                    onChange={(event) => setFormats((current) => ({ ...current, [title.slug]: event.target.value }))}
                  >
                    {title.formats.map((format) => (
                      <option key={format} value={format}>
                        {format}
                      </option>
                    ))}
                  </select>
                </label>
              ) : null}
              {taken ? <p className="text-sm text-gold">Already in your queue</p> : null}
              <div className="flex flex-wrap items-center gap-3">
                <button type="button" className="btn h-9 px-4" disabled={!chosen || taken} onClick={() => onAdd(title.slug, chosen)}>
                  Add to Queue
                </button>
                <button type="button" className="text-sm font-semibold text-gold hover:text-gold-soft" onClick={() => onDetails(title.slug)}>
                  Details
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </dialog>
  );
}
