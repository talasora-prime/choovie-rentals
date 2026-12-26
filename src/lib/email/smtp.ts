import { createTransport, type Transporter } from "nodemailer";
import { refusedRecipient } from "./recipient";
import type { EmailMessage, EmailSender, EmailSendOptions, EmailSendResult } from "./index";

export type SmtpConfig = {
  host: string;
  port: number;
  /** true for port 465 (implicit TLS); false means STARTTLS is required (e.g. 587). */
  secure: boolean;
  user: string;
  pass: string;
  from: string;
};

/** Thrown when SMTP config is incomplete or invalid. The message names variables, never values. */
export class SmtpConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SmtpConfigError";
  }
}

export const SMTP_ENV_VARS = ["SMTP_HOST", "SMTP_PORT", "SMTP_USER", "SMTP_PASS", "EMAIL_FROM"] as const;

/** Reads SMTP settings from process.env at call time (runtime, not build time). */
export function smtpConfigFromEnv(env: Record<string, string | undefined> = process.env): SmtpConfig {
  const read = (name: (typeof SMTP_ENV_VARS)[number]) => env[name]?.trim() ?? "";
  const missing = SMTP_ENV_VARS.filter((name) => !read(name));
  if (missing.length) {
    throw new SmtpConfigError(`SMTP email is not fully configured: ${missing.join(", ")} not set.`);
  }
  const rawPort = read("SMTP_PORT");
  const port = Number(rawPort);
  if (!/^\d+$/.test(rawPort) || port < 1 || port > 65535) {
    throw new SmtpConfigError("SMTP_PORT must be a port number (465 for TLS, 587 for STARTTLS).");
  }
  return {
    host: read("SMTP_HOST"),
    port,
    secure: port === 465,
    user: read("SMTP_USER"),
    pass: read("SMTP_PASS"),
    from: read("EMAIL_FROM"),
  };
}

/** Sends through SMTP with nodemailer. idempotencyKey has no SMTP equivalent and is ignored. */
export class SmtpSender implements EmailSender {
  private readonly transport: Transporter;

  constructor(private readonly config: SmtpConfig) {
    this.transport = createTransport({
      host: config.host,
      port: config.port,
      secure: config.secure,
      // On non-465 ports, never send credentials in plaintext: require STARTTLS.
      requireTLS: !config.secure,
      auth: { user: config.user, pass: config.pass },
    });
  }

  async send(message: EmailMessage, _options?: EmailSendOptions): Promise<EmailSendResult> {
    void _options;
    const refused = refusedRecipient(message.to);
    if (refused) return { ok: false, error: refused };
    try {
      const info = await this.transport.sendMail({
        from: this.config.from,
        to: message.to,
        subject: message.subject,
        text: message.text,
        html: message.html,
        ...(message.replyTo ? { replyTo: message.replyTo } : {}),
      });
      return { ok: true, id: info.messageId ?? null };
    } catch (err) {
      // Only the error code/class, never the message (it can echo server replies or addresses).
      const e = err as { name?: string; code?: string };
      return { ok: false, error: `SMTP send failed: ${e?.code ?? e?.name ?? "Error"}` };
    }
  }
}
