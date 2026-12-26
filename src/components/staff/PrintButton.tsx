"use client";

import { Button } from "@/components/ui/Button";

export const PrintButton = ({ children }: { children: string }) => <Button look="primary" onClick={() => window.print()}>{children}</Button>;
