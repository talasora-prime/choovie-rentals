"use client";

import { Button } from "@/components/ui";

/** One section failed to load. The tabs stay, and nothing the member saved is lost. */
export default function AccountError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <div className="acc-section" role="alert">
      <h1 className="acc-h1">This page didn&apos;t load</h1>
      <p className="acc-lede">Nothing was changed. Try again, or come back in a few minutes.</p>
      <div className="acc-buttons"><Button look="primary" onClick={() => retry()}>Try again</Button></div>
    </div>
  );
}
