"use client";

import { Button } from "@/components/ui/Button";
import { Notice } from "@/components/ui/Notice";

export default function StaffError({ error, retry }: { error: unknown; retry: () => void }) {
  const digest = error && typeof error === "object" && "digest" in error && typeof error.digest === "string" ? error.digest : null;
  return (
    <Notice tone="bad" title="This page didn't load" action={<Button size="sm" onClick={() => retry()}>Try again</Button>}>
      Nothing was changed by loading it. If you just saved something, check the box or the activity list before you do it again.{digest ? ` Number for the server log: ${digest}.` : ""}
    </Notice>
  );
}
