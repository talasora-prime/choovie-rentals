import { Resend } from "resend";
import { refusedRecipient } from "./recipient";
import type { EmailMessage, EmailSender, EmailSendOptions, EmailSendResult } from "./index";

/** Sends through the Resend HTTPS API. The generic idempotencyKey maps to Resend's Idempotency-Key. */
export class ResendSender implements EmailSender {
  private readonly client: Resend;

  constructor(
    apiKey: string,
    private readonly from: string,
  ) {
    this.client = new Resend(apiKey);
  }

  async send(message: EmailMessage, options?: EmailSendOptions): Promise<EmailSendResult> {
    const refused = refusedRecipient(message.to);
    if (refused) return { ok: false, error: refused };
    const { data, error } = await this.client.emails.send(
      {
        from: this.from,
        to: message.to,
        subject: message.subject,
        text: message.text,
        html: message.html,
        ...(message.replyTo ? { replyTo: message.replyTo } : {}),
      },
      options?.idempotencyKey ? { idempotencyKey: options.idempotencyKey } : undefined,
    );
    if (error) return { ok: false, error: `${error.name}: ${error.message}` };
    return { ok: true, id: data?.id ?? null };
  }
}
