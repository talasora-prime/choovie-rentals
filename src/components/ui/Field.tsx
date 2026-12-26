import { useId, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from "react";

type Shared = { label: ReactNode; hint?: ReactNode; error?: ReactNode };

function useField({ hint, error, id }: { hint?: ReactNode; error?: ReactNode; id?: string }) {
  const own = useId();
  const field = id ?? own;
  const notes = [error ? `${field}-error` : "", hint ? `${field}-hint` : ""].filter(Boolean).join(" ");
  return { field, aria: { id: field, "aria-invalid": error ? true : undefined, "aria-describedby": notes || undefined } as const };
}

function Shell({ field, label, hint, error, children }: Shared & { field: string; children: ReactNode }) {
  return (
    <div className="ui-field">
      <label htmlFor={field}>{label}</label>
      {hint ? <p id={`${field}-hint`} className="ui-hint">{hint}</p> : null}
      {children}
      {error ? <p id={`${field}-error`} className="ui-error" role="alert">{error}</p> : null}
    </div>
  );
}

export function TextField({ label, hint, error, id, trailing, ...rest }: Shared & { trailing?: ReactNode } & InputHTMLAttributes<HTMLInputElement>) {
  const { field, aria } = useField({ hint, error, id });
  return (
    <Shell {...{ field, label, hint, error }}>
      <span className="ui-control">
        <input {...rest} {...aria} />
        {trailing}
      </span>
    </Shell>
  );
}

export function TextArea({ label, hint, error, id, ...rest }: Shared & TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const { field, aria } = useField({ hint, error, id });
  return (
    <Shell {...{ field, label, hint, error }}>
      <textarea {...rest} {...aria} className="ui-control" />
    </Shell>
  );
}

export function SelectField({ label, hint, error, id, children, ...rest }: Shared & SelectHTMLAttributes<HTMLSelectElement>) {
  const { field, aria } = useField({ hint, error, id });
  return (
    <Shell {...{ field, label, hint, error }}>
      <span className="ui-control ui-select">
        <select {...rest} {...aria}>{children}</select>
      </span>
    </Shell>
  );
}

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
