"use client";

import { useState } from "react";
import { PlayIcon } from "@/components/site/icons";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";

/** YouTube is asked for nothing until someone presses play. */
export function TrailerButton({ id, name }: { id: string; name: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button icon={<PlayIcon />} aria-haspopup="dialog" onClick={() => setOpen(true)}>Trailer</Button>
      <Dialog open={open} onClose={() => setOpen(false)} title={`${name}: trailer`} look="wide">
        <iframe className="title-video" src={`https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0`} title={`${name} trailer`} allow="autoplay; encrypted-media; fullscreen; picture-in-picture" allowFullScreen />
      </Dialog>
    </>
  );
}
