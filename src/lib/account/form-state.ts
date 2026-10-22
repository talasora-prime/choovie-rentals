export type FormState = { status: "idle" | "error" | "success"; message: string };

export const idleForm: FormState = { status: "idle", message: "" };
