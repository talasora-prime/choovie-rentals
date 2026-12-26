"use client";

import { useState, type ReactNode } from "react";
import { Dialog } from "@/components/ui/Dialog";
import { posterUrl } from "@/lib/media";

/** The poster as a button: a tap shows it as large as the screen allows. */
export function PosterLarge({ posterKey, name, children }: { posterKey: string | null; name: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  if (!posterKey) return children;
  return (
    <>
      <button type="button" className="title-zoom" aria-haspopup="dialog" onClick={() => setOpen(true)}>
        {children}<span className="sr-only">, show it large</span>
      </button>
      <Dialog open={open} onClose={() => setOpen(false)} title={name} look="wide">
        <picture className="title-large">
          <source type="image/avif" srcSet={posterUrl(posterKey, 780, "avif")} />
          <img src={posterUrl(posterKey, 780)} alt={`Poster of ${name}`} width={780} height={1170} />
        </picture>
      </Dialog>
    </>
  );
}
