"use client";

import { useState } from "react";
import { Button, Dialog, ToastProvider, useToast } from "@/components/ui";

function Buttons() {
  const toast = useToast();
  const [open, setOpen] = useState<"dialog" | "sheet" | null>(null);
  return (
    <div className="flex flex-wrap gap-4">
      <Button onClick={() => toast({ text: "Made is in your queue", action: { label: "Undo", run: () => {} } })}>Show a message</Button>
      <Button onClick={() => setOpen("dialog")}>Open a dialog</Button>
      <Button onClick={() => setOpen("sheet")}>Open a sheet</Button>
      <Dialog open={open !== null} look={open ?? "dialog"} onClose={() => setOpen(null)} title="Filters" footer={<Button look="primary" onClick={() => setOpen(null)}>Show 42 titles</Button>}>
        <p>Focus stays in here until you close it.</p>
      </Dialog>
    </div>
  );
}

export function StyleguideExtras() {
  return <ToastProvider><Buttons /></ToastProvider>;
}
