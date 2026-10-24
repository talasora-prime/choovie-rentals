import { ResendSender } from "./resend";
import { SmtpConfigError, SmtpSender, smtpConfigFromEnv } from "./smtp";

/** Provider-neutral outgoing email. */
export type EmailMessage = {
  to: string;
  subject: string;
  text: string;
  html: string;
  /** Optional reply-to address. */
  replyTo?: string;
};

/** Generic send options. Providers that do not support an option may ignore it. */
export type EmailSendOptions = {
  /** Stable dedupe id so a retry of the same logical email is not delivered twice. */
  idempotencyKey?: string;
};

export type EmailSendResult = { ok: true; id: string | null } | { ok: false; error: string };

export interface EmailSender {
  send(message: EmailMessage, options?: EmailSendOptions): Promise<EmailSendResult>;
}

let override: EmailSender | null | undefined;

/** Tests inject a sender here. Pass undefined to go back to the env-based sender. */
export function setEmailSender(sender: EmailSender | null | undefined): void {
  override = sender;
}

const ALLOWED_PROVIDERS = ["resend", "smtp", "none", "fake"] as const;

/** Printable, length-capped copy of the provider name for logs (it is a selector, not a secret). */
function safeProviderLabel(value: string): string {
  return value.replace(/[^\x20-\x7e]/g, "?").replace(/"/g, "'").slice(0, 32);
}

const warned = new Set<string>();
function errorOnce(message: string): void {
  if (warned.has(message)) return;
  warned.add(message);
  console.error(message);
}
function warnOnce(message: string): void {
  if (warned.has(message)) return;
  warned.add(message);
  console.warn(message);
}

/**
 * Returns the configured sender, or null (no email is sent; reset links stay in the outbox).
 *
 * EMAIL_PROVIDER:
 * - unset/empty: "resend" when RESEND_API_KEY is set, otherwise no sender.
 * - "resend": needs RESEND_API_KEY and EMAIL_FROM, otherwise no sender.
 * - "smtp": needs SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS and EMAIL_FROM, otherwise no sender
 *   plus a warning naming the missing variables (never their values). See ./smtp.ts.
 * - "none" or "fake": no sender. A fake sender is only available to tests via setEmailSender.
 * - anything else: no sender, plus a server-side console.error naming the bad value and the allowed values.
 */
export function emailSender(): EmailSender | null {
  if (override !== undefined) return override;
  const provider = emailProvider();
  const apiKey = process.env.RESEND_API_KEY?.trim();
  const from = process.env.EMAIL_FROM?.trim();
  switch (provider) {
    case "":
    case "resend":
      if (!apiKey || !from) {
        // Warn when Resend was clearly intended: explicitly chosen, or half configured.
        if (provider === "resend" || apiKey || from) {
          const missing = [!apiKey && "RESEND_API_KEY", !from && "EMAIL_FROM"].filter(Boolean).join(" and ");
          warnOnce(`Resend email is not fully configured: ${missing} is not set. No email will be sent.`);
        }
        return null;
      }
      return new ResendSender(apiKey, from);
    case "smtp":
      try {
        return new SmtpSender(smtpConfigFromEnv());
      } catch (err) {
        if (err instanceof SmtpConfigError) {
          warnOnce(`${err.message} No email will be sent.`);
          return null;
        }
        throw err;
      }
    case "none":
      return null;
    case "fake":
      if (process.env.NODE_ENV === "production") {
        warnOnce("EMAIL_PROVIDER=fake is set in production. No email will be sent.");
      }
      return null;
    default:
      errorOnce(
        `EMAIL_PROVIDER has an unrecognized value "${safeProviderLabel(provider)}" (allowed: ${ALLOWED_PROVIDERS.join(", ")}). No email will be sent.`,
      );
      return null;
  }
}

/** Normalised EMAIL_PROVIDER ("" when unset). */
export function emailProvider(): string {
  return process.env.EMAIL_PROVIDER?.trim().toLowerCase() || "";
}

/** Tests only: forget which warnings were already logged. */
export function resetEmailWarnings(): void {
  warned.clear();
}

/** Public origin used for links in emails. Never derived from the request Host header. */
export function appUrl(): string | null {
  const raw = process.env.APP_URL?.trim();
  if (!raw) return null;
  try {
    const url = new URL(raw);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    return url.origin;
  } catch {
    return null;
  }
}
