import type { EmailMessage, EmailSender, EmailSendOptions, EmailSendResult } from "../../src/lib/email";

/** Test-only in-memory sender, injected with setEmailSender. Set `failWith` to simulate a provider error. */
export class FakeEmailSender implements EmailSender {
  readonly sent: (EmailMessage & { idempotencyKey?: string })[] = [];
  failWith: string | null = null;

  async send(message: EmailMessage, options?: EmailSendOptions): Promise<EmailSendResult> {
    if (this.failWith) return { ok: false, error: this.failWith };
    this.sent.push({ ...message, idempotencyKey: options?.idempotencyKey });
    return { ok: true, id: `fake-${this.sent.length}` };
  }
}
