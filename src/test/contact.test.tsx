import { readFileSync } from "node:fs";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/contact/route";
import { ContactForm } from "@/components/faq/ContactForm";
import { HONEYPOT, contactMessages } from "@/lib/contact-fields";
import { allowContact, clearContactLimits } from "@/lib/contact-limit";
import { SUPPORT_EMAIL } from "@/lib/support";

const valid = { name: "Ada Lovelace", email: "ada@example.com", question: "When does the next box ship?" };

const request = (body: BodyInit, headers: Record<string, string> = {}) =>
  new Request("http://choovie.test/api/contact", { method: "POST", headers: { host: "choovie.test", origin: "http://choovie.test", "content-type": "application/json", ...headers }, body });
const post = async (body: unknown, headers?: Record<string, string>) => {
  const response = await POST(request(JSON.stringify(body), headers));
  return { status: response.status, body: await response.json() };
};

beforeEach(clearContactLimits);
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("contact API", () => {
  it("accepts a good question and says that it was not sent", async () => {
    const { status, body } = await post(valid);
    expect(status).toBe(200);
    expect(body).toEqual({ result: "preview", message: contactMessages.preview });
    expect(body.message).toMatch(/not sent to Choovie/);
  });

  it("has no way to send, store or log a message", async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    const logs = (["log", "info", "warn", "error"] as const).map((level) => vi.spyOn(console, level));
    await post(valid);
    expect(fetchSpy).not.toHaveBeenCalled();
    for (const log of logs) expect(log).not.toHaveBeenCalled();
    for (const file of ["src/app/api/contact/route.ts", "src/lib/contact-fields.ts", "src/lib/contact-limit.ts"]) {
      const imports = [...readFileSync(file, "utf8").matchAll(/from "([^"]+)"/g)].map((match) => match[1]);
      expect(imports.filter((name) => /mail|outbox|@\/db|nodemailer|resend/.test(name!)), file).toEqual([]);
    }
  });

  it("refuses empty, malformed and too long input", async () => {
    const empty = await post({ name: " ", email: "nope", question: "" });
    expect(empty.status).toBe(400);
    expect(Object.keys(empty.body.errors)).toEqual(["name", "email", "question"]);
    const long = await post({ name: "A".repeat(121), email: `${"a".repeat(250)}@b.co`, question: "Q".repeat(4001) });
    expect(long.body.errors).toMatchObject({ name: expect.stringMatching(/120/), email: expect.stringMatching(/254/), question: expect.stringMatching(/4000/) });
    expect((await POST(request("not json"))).status).toBe(400);
    expect((await POST(request(JSON.stringify({ ...valid, question: "Q".repeat(40_000) })))).status).toBe(400);
  });

  it("refuses header injection and a recipient chosen by the browser", async () => {
    expect((await post({ ...valid, name: `Ada\r\nBcc: ${SUPPORT_EMAIL}` })).status).toBe(400);
    for (const key of ["to", "cc", "bcc", "from", "replyTo"]) {
      const { status, body } = await post({ ...valid, [key]: SUPPORT_EMAIL });
      expect(status, key).toBe(400);
      expect(body.errors.form).toMatch(/who receives/);
    }
  });

  it("refuses a post from another site", async () => {
    expect((await post(valid, { origin: "https://evil.example" })).status).toBe(403);
    expect((await post(valid, { origin: "null" })).status).toBe(403);
    vi.stubEnv("APP_URL", "https://choovie.example");
    expect((await post(valid, { origin: "https://choovie.example" })).status).toBe(200);
  });

  it("answers a bot in the trap field as if all went well, and does not count it", async () => {
    for (let i = 0; i < 12; i += 1) expect((await post({ ...valid, [HONEYPOT]: "https://spam.example" })).status).toBe(200);
    expect((await post(valid)).status).toBe(200);
  });

  it("stops repeated messages with a wait that refused tries don't extend", async () => {
    for (let i = 0; i < 3; i += 1) expect((await post(valid)).status).toBe(200);
    const limited = await post({ ...valid, email: "ADA@example.com" });
    expect(limited).toMatchObject({ status: 429, body: { result: "limited", message: expect.stringMatching(/Wait 10 minutes/) } });

    clearContactLimits();
    const from = request("");
    const start = 1_000_000;
    for (let i = 0; i < 3; i += 1) expect(allowContact(valid.email, from, start)).toBe(true);
    expect(allowContact(valid.email, from, start + 9 * 60_000)).toBe(false);
    expect(allowContact(valid.email, from, start + 10 * 60_000 + 1)).toBe(true);
    clearContactLimits();
    for (let i = 0; i < 10; i += 1) expect(allowContact(`person${i}@example.com`, from, start)).toBe(true);
    expect(allowContact("person11@example.com", from, start)).toBe(false);
  });

  it("works as a plain form and returns to the page", async () => {
    const send = (fields: Record<string, string>) => POST(request(new URLSearchParams(fields).toString(), { "content-type": "application/x-www-form-urlencoded" }));
    const good = await send(valid);
    expect([good.status, good.headers.get("location")]).toEqual([303, "/faq?contact=preview#contact"]);
    expect((await send({ ...valid, email: "nope" })).headers.get("location")).toBe("/faq?contact=invalid#contact");
  });
});

describe("contact form", () => {
  const fill = () => {
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: valid.name } });
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: valid.email } });
    fireEvent.change(screen.getByLabelText("Question"), { target: { value: valid.question } });
  };
  const send = () => fireEvent.click(screen.getByRole("button", { name: "Send question" }));
  const reply = (result: string, status = 200) => new Response(JSON.stringify({ result }), { status });

  it("says before and after sending that nothing goes to Choovie, and gives the real address", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(reply("preview")));
    render(<ContactForm />);
    expect(screen.getByText(/doesn't send yet/)).toHaveTextContent(SUPPORT_EMAIL);
    fill();
    send();
    const notice = (await screen.findByText("Not sent: this is a preview")).closest('[role="status"]');
    expect(notice).toHaveTextContent(SUPPORT_EMAIL);
    expect(screen.getByLabelText("Question")).toHaveValue(valid.question);
    expect(screen.queryByText(/message sent|thank you/i)).toBeNull();
  });

  it("asks for the missing fields without a request", () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    render(<ContactForm />);
    send();
    expect(screen.getByLabelText("Name")).toHaveFocus();
    expect(screen.getByLabelText("Email")).toHaveAccessibleDescription("Enter your email address.");
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("keeps the text after a failure, and sends only once at a time", async () => {
    const fetchSpy = vi.fn().mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce(reply("limited", 429));
    vi.stubGlobal("fetch", fetchSpy);
    render(<ContactForm />);
    fill();
    const form = screen.getByRole("button", { name: "Send question" }).closest("form")!;
    fireEvent.submit(form);
    fireEvent.submit(form);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(await screen.findByText(contactMessages.failed)).toBeVisible();
    expect(screen.getByLabelText("Question")).toHaveValue(valid.question);
    await waitFor(() => expect(screen.getByRole("button", { name: "Send question" })).toBeEnabled());
    send();
    expect(await screen.findByText(contactMessages.limited)).toBeVisible();
  });
});
