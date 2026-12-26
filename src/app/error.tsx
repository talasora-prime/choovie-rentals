"use client";

import { ProblemPage } from "@/components/errors/ProblemPage";
import { Button } from "@/components/ui/Button";
import { SUPPORT_EMAIL } from "@/lib/support";

/** `digest` finds the matching line in the server log. The error text itself is never shown. */
export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  const digest = error && typeof error === "object" && "digest" in error && typeof error.digest === "string" ? error.digest : null;
  return (
    <ProblemPage title="This page didn't load" action={<Button look="primary" onClick={() => retry()}>Try again</Button>}>
      <p>The problem is on our side. Try again in a moment. If it keeps happening, email {SUPPORT_EMAIL} and tell us what you were doing.</p>
      {digest ? <p className="text-muted">Mention this number: {digest}</p> : null}
    </ProblemPage>
  );
}
