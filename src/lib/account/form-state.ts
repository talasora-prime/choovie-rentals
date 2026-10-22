export type FormFieldName =
  | "email"
  | "identifier"
  | "password"
  | "username"
  | "currentPassword"
  | "newPassword"
  | "confirmPassword";

export type FormState = {
  status: "idle" | "error" | "success";
  message: string;
  fields?: Partial<Record<FormFieldName, string>>;
};

export const idleForm: FormState = { status: "idle", message: "" };
