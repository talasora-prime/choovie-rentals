import { Resend } from "resend";

export type EmailMessage = {
  to: string;
  subject: string;
  text: string;
  html: string;
  /** Sent as the Resend Idempotency-Key so a retry of the same outbox row is not delivered twice. */
  idempotencyKey: string;
};

export type EmailSendResult = { ok: true; id: string | null } | { ok: false; error: string };

export interface EmailSender {
  send(message: EmailMessage): Promise<EmailSendResult>;
}

/** Sends through the Resend HTTPS API. */
export class ResendSender implements EmailSender {
  private readonly client: Resend;

  constructor(
    apiKey: string,
    private readonly from: string,
  ) {
    this.client = new Resend(apiKey);
  }

  async send(message: EmailMessage): Promise<EmailSendResult> {
    const { data, error } = await this.client.emails.send(
      { from: this.from, to: message.to, subject: message.subject, text: message.text, html: message.html },
      { idempotencyKey: message.idempotencyKey },
    );
    if (error) return { ok: false, error: `${error.name}: ${error.message}` };
    return { ok: true, id: data?.id ?? null };
  }
}

/** In-memory sender for tests. Set `failWith` to simulate a provider error. */
export class FakeEmailSender implements EmailSender {
  readonly sent: EmailMessage[] = [];
  failWith: string | null = null;

  async send(message: EmailMessage): Promise<EmailSendResult> {
    if (this.failWith) return { ok: false, error: this.failWith };
    this.sent.push(message);
    return { ok: true, id: `fake-${this.sent.length}` };
  }
}

let override: EmailSender | null | undefined;

/** Tests swap the sender here. Pass undefined to go back to the env-based sender. */
export function setEmailSender(sender: EmailSender | null | undefined): void {
  override = sender;
}

/**
 * Returns the configured sender, or null when RESEND_API_KEY or EMAIL_FROM is unset.
 * With null, password resets stay in the local outbox only (no email is sent).
 */
export function emailSender(): EmailSender | null {
  if (override !== undefined) return override;
  const apiKey = process.env.RESEND_API_KEY?.trim();
  const from = process.env.EMAIL_FROM?.trim();
  if (!apiKey || !from) return null;
  return new ResendSender(apiKey, from);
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
