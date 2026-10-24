// Contact mail boundary. The recipient is fixed here. A future sender must set
// Reply-To to the customer email. The default sender does not open a network connection.
// Dave owns the shared Resend integration; this module does not call it.

export const CONTACT_RECIPIENT = "customersupport@choovierentals.com";

export const contactLimits = { name: 120, email: 254, question: 4000 } as const;

const emailShape = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export type ContactFields = {
  name: string;
  email: string;
  question: string;
};

export type ContactErrors = Partial<Record<keyof ContactFields, string>>;

export type ContactMail = ContactFields & {
  to: typeof CONTACT_RECIPIENT;
  replyTo: string;
};

export type ContactDelivery =
  | { status: "sent" }
  | { status: "unavailable"; message: string }
  | { status: "failed"; message: string };

export type ContactSender = (mail: ContactMail) => Promise<ContactDelivery>;

export const unavailableMessage =
  "Email is not available yet. You can email customersupport@choovierentals.com directly.";

export const failedMessage =
  "The message could not be sent. You can email customersupport@choovierentals.com directly.";

const unavailableSender: ContactSender = async () => ({
  status: "unavailable",
  message: unavailableMessage,
});

let sender: ContactSender = unavailableSender;

export function setContactSender(next: ContactSender | null) {
  sender = next ?? unavailableSender;
}

export function deliverContact(mail: ContactMail) {
  return sender(mail);
}

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

export function validateContact(input: unknown): { ok: true; value: ContactMail } | { ok: false; errors: ContactErrors } {
  const record = input && typeof input === "object" ? (input as Record<string, unknown>) : {};
  const name = text(record.name);
  const email = text(record.email);
  const question = text(record.question);
  const errors: ContactErrors = {};

  if (!name) errors.name = "Enter your name.";
  else if (name.length > contactLimits.name) errors.name = "Name must be 120 characters or fewer.";

  if (!email) errors.email = "Enter your email.";
  else if (email.length > contactLimits.email) errors.email = "Email must be 254 characters or fewer.";
  else if (!emailShape.test(email)) errors.email = "Enter a valid email address.";

  if (!question) errors.question = "Enter your question.";
  else if (question.length > contactLimits.question) errors.question = "Question must be 4000 characters or fewer.";

  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, value: { name, email, question, to: CONTACT_RECIPIENT, replyTo: email } };
}
