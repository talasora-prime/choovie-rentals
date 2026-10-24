import { beforeEach, describe, expect, it, vi } from "vitest";

const { sendMail, createTransport } = vi.hoisted(() => {
  const sendMail = vi.fn();
  const createTransport = vi.fn((_opts: unknown) => ({ sendMail }));
  return { sendMail, createTransport };
});
vi.mock("nodemailer", () => ({ default: { createTransport }, createTransport }));

import { SmtpConfigError, SmtpSender, smtpConfigFromEnv } from "@/lib/email/smtp";

const base = {
  SMTP_HOST: "smtp.example.test",
  SMTP_PORT: "587",
  SMTP_USER: "user-dummy",
  SMTP_PASS: "pass_secret_value",
  EMAIL_FROM: "Choovie <from@example.com>",
};

describe("smtpConfigFromEnv", () => {
  it("587 uses STARTTLS (secure false)", () => {
    expect(smtpConfigFromEnv({ ...base })).toMatchObject({ host: "smtp.example.test", port: 587, secure: false });
  });
  it("465 uses implicit TLS (secure true)", () => {
    expect(smtpConfigFromEnv({ ...base, SMTP_PORT: "465" }).secure).toBe(true);
  });
  it("lists every missing variable and never leaks values", () => {
    let error: unknown;
    try {
      smtpConfigFromEnv({ ...base, SMTP_USER: " ", SMTP_PASS: undefined, EMAIL_FROM: "" });
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(SmtpConfigError);
    const msg = (error as Error).message;
    expect(msg).toContain("SMTP_USER");
    expect(msg).toContain("SMTP_PASS");
    expect(msg).toContain("EMAIL_FROM");
    expect(msg).not.toContain("smtp.example.test");
    expect(msg).not.toContain("pass_secret_value");
  });
  it("rejects a non-numeric port without echoing it", () => {
    expect(() => smtpConfigFromEnv({ ...base, SMTP_PORT: "abc" })).toThrow(/SMTP_PORT must be a port/);
    expect(() => smtpConfigFromEnv({ ...base, SMTP_PORT: "abc" })).not.toThrow(/abc/);
  });
});

describe("SmtpSender", () => {
  beforeEach(() => {
    sendMail.mockReset();
    createTransport.mockClear();
  });

  it("builds a STARTTLS transport for 587", () => {
    new SmtpSender(smtpConfigFromEnv({ ...base }));
    expect(createTransport).toHaveBeenCalledWith({
      host: "smtp.example.test",
      port: 587,
      secure: false,
      requireTLS: true,
      auth: { user: "user-dummy", pass: "pass_secret_value" },
    });
  });

  it("builds a secure transport for 465", () => {
    new SmtpSender(smtpConfigFromEnv({ ...base, SMTP_PORT: "465" }));
    expect(createTransport).toHaveBeenCalledWith(expect.objectContaining({ port: 465, secure: true, requireTLS: false }));
  });

  it("sends the message from EMAIL_FROM", async () => {
    sendMail.mockResolvedValue({ messageId: "<id-1>" });
    const sender = new SmtpSender(smtpConfigFromEnv({ ...base }));
    const result = await sender.send({ to: "u@example.com", subject: "S", text: "T", html: "<p>T</p>", replyTo: "r@example.com" });
    expect(result).toEqual({ ok: true, id: "<id-1>" });
    expect(sendMail).toHaveBeenCalledWith({
      from: "Choovie <from@example.com>",
      to: "u@example.com",
      subject: "S",
      text: "T",
      html: "<p>T</p>",
      replyTo: "r@example.com",
    });
  });

  it("returns an error result without leaking server text", async () => {
    sendMail.mockRejectedValue(Object.assign(new Error("535 auth failed for user-dummy"), { code: "EAUTH" }));
    const sender = new SmtpSender(smtpConfigFromEnv({ ...base }));
    const result = await sender.send({ to: "u@example.com", subject: "S", text: "T", html: "T" });
    expect(result).toEqual({ ok: false, error: "SMTP send failed: EAUTH" });
  });
});
