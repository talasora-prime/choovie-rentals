"use client";

import { useState, type ComponentProps } from "react";
import { Button, Notice, TextField } from "@/components/ui";
import type { FormState } from "./form-state";

/** A password with a button to see it. Password managers need the right `autoComplete`. */
export function PasswordField({ autoComplete, ...rest }: Omit<ComponentProps<typeof TextField>, "type" | "trailing"> & { autoComplete: "current-password" | "new-password" }) {
  const [shown, setShown] = useState(false);
  return (
    <TextField
      {...rest}
      autoComplete={autoComplete}
      type={shown ? "text" : "password"}
      autoCapitalize="none"
      spellCheck={false}
      trailing={
        <button type="button" className="acc-show" aria-label={shown ? "Hide password" : "Show password"} onClick={() => setShown(!shown)}>
          {shown ? "Hide" : "Show"}
        </button>
      }
    />
  );
}

/** What the server said about the whole form. It takes the focus when no field is wrong. */
export function FormMessage({ state }: { state: FormState }) {
  if (!state.message) return null;
  return (
    <div tabIndex={-1} data-form-message="" className="acc-message" role={state.status === "error" ? undefined : "status"}>
      <Notice tone={state.status === "error" ? "bad" : "good"} title={state.message} />
    </div>
  );
}

export function SubmitButton({ busy, children, look = "primary", block }: { busy: boolean; children: string; look?: "primary" | "secondary" | "danger"; block?: boolean }) {
  return <Button type="submit" look={look} busy={busy} block={block}>{children}</Button>;
}
