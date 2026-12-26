export type FormState = {
  /** idle before the first try, then what the server said. */
  status: "idle" | "error" | "done";
  /** About the whole form. */
  message?: string;
  /** Next to a field, keyed by the field's name. */
  fields?: Record<string, string>;
  /** The bank wants the member to confirm a payment. The browser does that and sends the form again. */
  clientSecret?: string;
};

export type FormAction = (state: FormState, form: FormData) => Promise<FormState>;

export const idle: FormState = { status: "idle" };
export const bad = (message: string): FormState => ({ status: "error", message });
export const badFields = (fields: Record<string, string>): FormState => ({ status: "error", fields });
export const done = (message: string): FormState => ({ status: "done", message });
