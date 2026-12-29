"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";

/** A link or codes that are shown once. Without the clipboard, for example on http, a tap selects everything. */
export function CopyText({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="st-copy">
      <pre tabIndex={0}>{text}</pre>
      <Button size="sm" onClick={() => void navigator.clipboard?.writeText(text).then(() => setCopied(true), () => undefined)}>{copied ? "Copied" : "Copy"}</Button>
    </div>
  );
}
