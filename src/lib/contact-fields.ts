// Client-safe contact validation and public copy. Delivery settings stay in contact-mail.ts.

export const contactLimits = { name: 120, email: 254, question: 4000 } as const;

/** Public mailbox shown only as a manual mailto. It is not the delivery recipient. */
export const contactManualAddress = "customersupport@choovierentals.com";

export const contactSentDetail = "Your question was sent.";

export const unavailableMessage =
  "Email is not available yet. You can email customersupport@choovierentals.com directly.";

export const failedMessage =
  "The message could not be sent. You can email customersupport@choovierentals.com directly.";

export const limitedMessage =
  "Please wait a few minutes before sending another question. You can email customersupport@choovierentals.com directly.";

const emailShape = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const controls = /[\u0000-\u001F\u007F]/;
const questionControls = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;
const recipientKeys = ["to", "cc", "bcc", "recipient", "replyTo", "reply_to", "from"] as const;

export type ContactFields = {
  name: string;
  email: string;
  question: string;
};

export type ContactErrors = Partial<Record<keyof ContactFields | "form", string>>;

export function isSingleEmail(value: string): boolean {
  return value.length <= contactLimits.email && emailShape.test(value) && !controls.test(value);
}

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

export function validateContact(input: unknown): { ok: true; value: ContactFields } | { ok: false; errors: ContactErrors } {
  const record =
    input && typeof input === "object" && !Array.isArray(input) ? (input as Record<string, unknown>) : {};
  if (recipientKeys.some((key) => Object.prototype.hasOwnProperty.call(record, key))) {
    return { ok: false, errors: { form: "The form cannot choose the recipient." } };
  }

  const name = text(record.name);
  const email = text(record.email);
  const question = text(record.question).replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const errors: ContactErrors = {};

  if (!name) errors.name = "Enter your name.";
  else if (controls.test(name)) errors.name = "Enter a valid name.";
  else if (name.length > contactLimits.name) errors.name = "Name must be 120 characters or fewer.";

  if (!email) errors.email = "Enter your email.";
  else if (!isSingleEmail(email)) errors.email = email.length > contactLimits.email
    ? "Email must be 254 characters or fewer."
    : "Enter a valid email address.";

  if (!question) errors.question = "Enter your question.";
  else if (questionControls.test(question)) errors.question = "Enter a valid question.";
  else if (question.length > contactLimits.question) errors.question = "Question must be 4000 characters or fewer.";

  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, value: { name, email, question } };
}
