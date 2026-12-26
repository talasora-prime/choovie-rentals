"use client";

import { useRef, useState } from "react";
import { Button, Notice } from "@/components/ui";
import { CardFields, type CardFieldsHandle } from "./CardFields";

/** The card fields with their own button, for pages where saving the card is the whole job. */
export function SaveCard({ onSaved, label = "Save card" }: { onSaved: () => void; label?: string }) {
  const card = useRef<CardFieldsHandle>(null);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    if (busy || !card.current) return;
    setBusy(true);
    setError(null);
    const result = await card.current.save();
    setBusy(false);
    if (result.ok) onSaved();
    else setError(result.error);
  }

  return (
    <form
      className="grid gap-5"
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <CardFields ref={card} onReady={setReady} />
      {error ? <Notice tone="bad">{error}</Notice> : null}
      <Button type="submit" look="primary" busy={busy} disabled={!ready}>
        {label}
      </Button>
    </form>
  );
}
