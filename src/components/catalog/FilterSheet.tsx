"use client";

import type { ReactNode } from "react";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";

/** The filters on a phone: a sheet from the bottom, with how many titles they leave. */
export default function FilterSheet({ open, onClose, show, onClear, children }: { open: boolean; onClose: () => void; show: string; onClear?: () => void; children: ReactNode }) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      look="sheet"
      title="Filters"
      footer={<>
        <Button look="primary" className="flex-1" onClick={onClose}>{show}</Button>
        {onClear ? <Button look="quiet" onClick={onClear}>Clear all</Button> : null}
      </>}
    >
      {children}
    </Dialog>
  );
}
