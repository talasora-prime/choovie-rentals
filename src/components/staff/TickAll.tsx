"use client";

import { Button } from "@/components/ui/Button";

/** Tick every box of a form on this page, or none when all are ticked. */
export function TickAll({ form, name }: { form: string; name: string }) {
  return (
    <Button
      size="sm"
      look="quiet"
      onClick={() => {
        const boxes = [...document.querySelectorAll<HTMLInputElement>(`input[type="checkbox"][form="${form}"][name="${name}"]`)];
        const all = boxes.every((box) => box.checked);
        for (const box of boxes) box.checked = !all;
      }}
    >
      Tick all on this page
    </Button>
  );
}
