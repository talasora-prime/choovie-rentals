"use client";

import { Button } from "@/components/ui/Button";

export function PrintButton({ children }: { children: string }) {
  return <Button look="primary" size="sm" onClick={() => window.print()}>{children}</Button>;
}
