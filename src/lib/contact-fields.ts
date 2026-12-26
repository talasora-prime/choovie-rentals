// The contact form's rules and words. Safe to import in the browser; the server checks everything again.

export const contactLimits = { name: 120, email: 254, question: 4000 } as const;

/** A field people never see. Only bots fill it in. */
export const HONEYPOT = "website";

export type ContactFields = { name: string; email: string; question: string };
export type ContactErrors = Partial<Record<keyof ContactFields | "form", string>>;

/** preview: checked and dropped, nobody receives it. */
export type ContactResult = "preview" | "invalid" | "limited" | "failed";

export const contactMessages: Record<Exclude<ContactResult, "invalid">, string> = {
  preview: "This is a preview of the new site, so your message was not sent to Choovie. Nothing was saved.",
  limited: "Too many messages in a short time. Wait 10 minutes, then try again.",
  failed: "We couldn't check your message. Check your connection and try again.",
};

const emailShape = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const controls = /[\u0000-\u001F\u007F]/;
const questionControls = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;
const recipientKeys = ["to", "cc", "bcc", "recipient", "replyTo", "reply_to", "from"];

const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");

export function validateContact(input: unknown): { ok: true; value: ContactFields } | { ok: false; errors: ContactErrors } {
  const record = input && typeof input === "object" && !Array.isArray(input) ? (input as Record<string, unknown>) : {};
  if (recipientKeys.some((key) => Object.hasOwn(record, key))) {
    return { ok: false, errors: { form: "The form cannot choose who receives the message." } };
  }

  const name = text(record.name);
  const email = text(record.email);
  const question = text(record.question).replace(/\r\n?/g, "\n");
  const errors: ContactErrors = {};

  if (!name) errors.name = "Enter your name.";
  else if (controls.test(name)) errors.name = "Enter your name on one line.";
  else if (name.length > contactLimits.name) errors.name = `Use ${contactLimits.name} characters or fewer.`;

  if (!email) errors.email = "Enter your email address.";
  else if (email.length > contactLimits.email) errors.email = `Use ${contactLimits.email} characters or fewer.`;
  else if (!emailShape.test(email) || controls.test(email)) errors.email = "Enter an email address like name@example.com.";

  if (!question) errors.question = "Enter your question.";
  else if (questionControls.test(question)) errors.question = "Your question has characters we can't read. Type it again.";
  else if (question.length > contactLimits.question) errors.question = `Use ${contactLimits.question} characters or fewer.`;

  return Object.keys(errors).length > 0 ? { ok: false, errors } : { ok: true, value: { name, email, question } };
}
