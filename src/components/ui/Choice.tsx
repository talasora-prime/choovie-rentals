import type { InputHTMLAttributes, ReactNode } from "react";

/** Checkbox or radio with a full-width 44px target. `note` sits at the right, for a count or a price. */
export function Choice({ label, note, type = "checkbox", ...rest }: { label: ReactNode; note?: ReactNode } & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className="ui-choice">
      <input type={type} {...rest} />
      <span>{label}</span>
      {note === undefined ? null : <span className="ui-choice-note">{note}</span>}
    </label>
  );
}
