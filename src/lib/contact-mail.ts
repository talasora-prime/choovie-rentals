// Server-only contact delivery. ContactForm must not import this module.
// shortcut: in-memory per process, upgrade when contact mail runs in more than one app process.

import { clientIp } from "@/lib/auth/rate-limit";
import {
  failedMessage,
  isSingleEmail,
  limitedMessage,
  unavailableMessage,
  type ContactFields,
} from "@/lib/contact-fields";
import { emailSender, type EmailMessage } from "@/lib/email";

export type ContactDelivery =
  | { status: "sent" }
  | { status: "unavailable"; message: string }
  | { status: "failed"; message: string }
  | { status: "limited"; message: string };

const MINUTE = 60_000;
type Rule = { max: number; windowMs: number };

/** Three sends per 10 minutes, so one immediate retry still fits. */
const EMAIL_RULES: Rule[] = [{ max: 3, windowMs: 10 * MINUTE }];
/** Ten per 10 minutes and 30 per hour for one client address. */
const IP_RULES: Rule[] = [
  { max: 10, windowMs: 10 * MINUTE },
  { max: 30, windowMs: 60 * MINUTE },
];

const hits = new Map<string, number[]>();
const warned = new Set<string>();

function allowed(key: string, rules: Rule[], now: number): boolean {
  const longest = Math.max(...rules.map((rule) => rule.windowMs));
  const recent = (hits.get(key) ?? []).filter((stamp) => now - stamp < longest);
  hits.set(key, recent);
  return rules.every((rule) => recent.filter((stamp) => now - stamp < rule.windowMs).length < rule.max);
}

function allowContactSend(email: string, ip: string, now: number): boolean {
  const emailKey = `contact-email:${email.toLowerCase()}`;
  const ipKey = `contact-ip:${ip}`;
  const ok = allowed(emailKey, EMAIL_RULES, now) && allowed(ipKey, IP_RULES, now);
  // Only allowed sends count toward the quota, so denied retries do not extend the window.
  if (ok) {
    hits.get(emailKey)?.push(now);
    hits.get(ipKey)?.push(now);
  }
  if (hits.size > 10_000) hits.clear();
  return ok;
}

function warnOnce(message: string): void {
  if (warned.has(message)) return;
  warned.add(message);
  console.warn(message);
}

/** Tests only. */
export function clearContactRateLimits(): void {
  hits.clear();
}

type Env = Record<string, string | undefined>;

/**
 * Explicit test delivery. Anything except CONTACT_DELIVERY=test and one external
 * mailbox fails closed. Company addresses are never a fallback.
 */
export function contactTestRecipient(env: Env): { ok: true; to: string } | { ok: false } {
  const mode = env.CONTACT_DELIVERY?.trim().toLowerCase() ?? "";
  const to = env.CONTACT_TO?.trim() ?? "";
  if (mode !== "test" || !isSingleEmail(to)) return { ok: false };
  if (to.toLowerCase().endsWith("@choovierentals.com")) return { ok: false };
  return { ok: true, to };
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export const contactSubject = "Ask Choovie question";

export function contactEmail(fields: ContactFields, to: string): EmailMessage {
  const text = [
    "A question was submitted from the Choovie FAQ form.",
    "",
    `Name: ${fields.name}`,
    `Email: ${fields.email}`,
    "",
    "Question:",
    fields.question,
  ].join("\n");
  const html = `<!doctype html>
<html>
  <body style="font-family: Arial, Helvetica, sans-serif; color: #1a1a1a; line-height: 1.5;">
    <p>A question was submitted from the Choovie FAQ form.</p>
    <p><strong>Name:</strong> ${escapeHtml(fields.name)}<br><strong>Email:</strong> ${escapeHtml(fields.email)}</p>
    <p><strong>Question:</strong></p>
    <pre style="font-family: inherit; white-space: pre-wrap;">${escapeHtml(fields.question)}</pre>
  </body>
</html>`;
  return { to, subject: contactSubject, text, html, replyTo: fields.email };
}

export async function deliverContact(
  fields: ContactFields,
  source: Request | Headers,
  env: Env = process.env,
  now = Date.now(),
): Promise<ContactDelivery> {
  const recipient = contactTestRecipient(env);
  if (!recipient.ok) {
    warnOnce("Contact email test delivery is not configured. No contact email will be sent.");
    return { status: "unavailable", message: unavailableMessage };
  }
  const sender = emailSender();
  if (!sender) {
    warnOnce("Contact email has no sender configured. No contact email will be sent.");
    return { status: "unavailable", message: unavailableMessage };
  }
  if (!allowContactSend(fields.email, clientIp(source), now)) {
    return { status: "limited", message: limitedMessage };
  }
  try {
    const result = await sender.send(contactEmail(fields, recipient.to));
    if (!result.ok) {
      console.error("Contact email was not accepted.");
      return { status: "failed", message: failedMessage };
    }
    return { status: "sent" };
  } catch {
    console.error("Contact email send threw.");
    return { status: "failed", message: failedMessage };
  }
}
