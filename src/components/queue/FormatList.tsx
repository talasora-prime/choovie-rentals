"use client";

import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { FormatMark } from "@/components/ui/FormatMark";
import { FORMAT_LABEL } from "@/lib/catalog/types";
import type { FormatOption } from "@/lib/queue/disc-view";

type Props = {
  open: boolean;
  onClose: () => void;
  name: string;
  options: FormatOption[];
  comingSoon: boolean;
  isQueued: (discId: string) => boolean;
  onPick: (option: FormatOption) => void;
  onRemove?: () => void;
};

/** The formats a title has, with stock. One tap changes the disc in the queue. */
export default function FormatList({ open, onClose, name, options, comingSoon, isQueued, onPick, onRemove }: Props) {
  return (
    <Dialog open={open} onClose={onClose} title={`${name}: which format?`} footer={onRemove ? <Button look="quiet" onClick={onRemove}>Remove from queue</Button> : null}>
      <ul className="q-formats">
        {options.map((option) => (
          <li key={option.discId}>
            <span>
              <FormatMark format={option.format} label />
              <small>{comingSoon ? "Coming soon" : option.inStock ? "On the shelf" : "All copies are out"}{option.format === "4K UHD" ? ". Needs a 4K player" : ""}</small>
            </span>
            {isQueued(option.discId) ? <strong>In your queue</strong> : <Button size="sm" aria-label={`Choose ${FORMAT_LABEL[option.format]}`} onClick={() => onPick(option)}>Choose</Button>}
          </li>
        ))}
      </ul>
    </Dialog>
  );
}
