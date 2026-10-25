import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import { failedMessage, validateContact } from "@/lib/contact-fields";
import {
  clearContactRateLimits,
  contactEmail,
  contactSubject,
  contactTestRecipient,
  deliverContact,
} from "@/lib/contact-mail";
import { setEmailSender } from "@/lib/email";

const fields = {
  name: "Ada & Co <script>",
  email: "ada@example.com",
  question: "Is 4K ready?\n<img src=x onerror=alert(1)>",
};

const env = { CONTACT_DELIVERY: "test", CONTACT_TO: "qa.contact@example.com" };

afterEach(() => {
  setEmailSender(null);
  clearContactRateLimits();
});

describe("contact delivery", () => {
  it("accepts only an explicit external test recipient", () => {
    expect(contactTestRecipient({}).ok).toBe(false);
    expect(contactTestRecipient({ CONTACT_DELIVERY: "test" }).ok).toBe(false);
    expect(contactTestRecipient({ CONTACT_DELIVERY: "test", CONTACT_TO: "not-an-email" }).ok).toBe(false);
    expect(contactTestRecipient({ CONTACT_DELIVERY: "test", CONTACT_TO: "one@example.com,two@example.com" }).ok).toBe(false);
    expect(contactTestRecipient({ CONTACT_DELIVERY: "test", CONTACT_TO: "customersupport@choovierentals.com" }).ok).toBe(false);
    expect(contactTestRecipient({ CONTACT_DELIVERY: "test", CONTACT_TO: "Alias@ChoovieRentals.com" }).ok).toBe(false);
    expect(contactTestRecipient({ CONTACT_DELIVERY: "live", CONTACT_TO: "qa.contact@example.com" }).ok).toBe(false);
    expect(contactTestRecipient({ CONTACT_DELIVERY: " TEST ", CONTACT_TO: " QA.Contact@example.com " })).toEqual({
      ok: true,
      to: "QA.Contact@example.com",
    });
  });

  it("keeps the question in the body and the reply address on Reply-To", () => {
    const hostile = validateContact({
      name: "Ada\r\nBcc: customersupport@choovierentals.com",
      email: "ada@example.com",
      question: "Hello",
    });
    expect(hostile.ok).toBe(false);

    const message = contactEmail(fields, "qa.contact@example.com");
    expect(message.subject).toBe(contactSubject);
    expect(message.subject).not.toMatch(/[\r\n<>]/);
    expect(message.to).toBe("qa.contact@example.com");
    expect(message.replyTo).toBe(fields.email);
    expect(Object.keys(message).sort()).toEqual(["html", "replyTo", "subject", "text", "to"]);
    expect(message.text).toContain("Name: Ada & Co <script>");
    expect(message.text).toContain("Email: ada@example.com");
    expect(message.text).toContain("Is 4K ready?\n<img src=x onerror=alert(1)>");
    expect(message.html).toContain("&lt;script&gt;");
    expect(message.html).toContain("&lt;img src=x onerror=alert(1)&gt;");
    expect(message.html).not.toContain("<script>");
    expect(message.html).not.toContain("<img");
    expect(message.html).toContain("Ada &amp; Co");
  });

  it("fails closed without a sender and hides provider failures", async () => {
    let calls = 0;
    setEmailSender({
      async send() {
        calls += 1;
        return { ok: true, id: "should-not-send" };
      },
    });
    const missing = await deliverContact(fields, new Headers(), {});
    expect(missing).toMatchObject({ status: "unavailable" });
    expect(calls).toBe(0);

    setEmailSender(null);
    const noSender = await deliverContact(fields, new Headers(), env);
    expect(noSender).toMatchObject({ status: "unavailable" });

    setEmailSender({
      async send() {
        return { ok: false, error: "SMTP send failed: secret-pass" };
      },
    });
    const rejected = await deliverContact(fields, new Headers(), env);
    expect(rejected).toEqual({ status: "failed", message: failedMessage });
    expect(JSON.stringify(rejected)).not.toMatch(/secret-pass|qa\.contact/);

    setEmailSender({
      async send() {
        throw new Error("socket reset api-key");
      },
    });
    const thrown = await deliverContact(fields, new Headers(), env, 50_000);
    expect(thrown).toEqual({ status: "failed", message: failedMessage });
    expect(JSON.stringify(thrown)).not.toMatch(/api-key/);
  });

  it("does not let denied attempts extend the rate-limit window", async () => {
    setEmailSender({
      async send() {
        return { ok: true, id: "sent" };
      },
    });
    const start = 1_000_000;
    for (let i = 0; i < 3; i += 1) {
      expect(await deliverContact(fields, new Headers(), env, start)).toEqual({ status: "sent" });
    }
    const nineMinutes = start + 9 * 60_000;
    for (let i = 0; i < 3; i += 1) {
      expect(await deliverContact(fields, new Headers(), env, nineMinutes)).toMatchObject({ status: "limited" });
    }
    expect(await deliverContact(fields, new Headers(), env, start + 10 * 60_000 + 1)).toEqual({ status: "sent" });
  });

  it("keeps the private recipient and provider code out of the client form", () => {
    const form = readFileSync("src/components/faq/ContactForm.tsx", "utf8");
    const client = readFileSync("src/lib/contact-fields.ts", "utf8");
    const server = readFileSync("src/lib/contact-mail.ts", "utf8");
    const example = readFileSync(".env.example", "utf8");
    expect(form).not.toMatch(/contact-mail|CONTACT_TO|CONTACT_DELIVERY|@gmail\.com/i);
    expect(client).not.toMatch(/CONTACT_TO|emailSender|@gmail\.com/i);
    expect(server).not.toMatch(/@gmail\.com/i);
    expect(example).not.toMatch(/@gmail\.com/i);
    expect(example).toContain("CONTACT_TO=");
  });
});
