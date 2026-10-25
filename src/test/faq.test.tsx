import type { ReactNode } from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/contact/route";
import Home from "@/app/page";
import { contactSentDetail, failedMessage, unavailableMessage } from "@/lib/contact-fields";
import { clearContactRateLimits } from "@/lib/contact-mail";
import { setEmailSender, type EmailMessage } from "@/lib/email";
import { faqById, faqItemCount, filterFaq, homeFaq, unresolvedFaqFacts } from "@/lib/faq";

vi.mock("next/link", () => ({
  default: ({ href, className, children }: { href: string; className?: string; children?: ReactNode }) => (
    <a href={typeof href === "string" ? href : ""} className={className}>
      {children}
    </a>
  ),
}));

import FaqRoute from "@/app/faq/page";

const valid = {
  name: "Ada Lovelace",
  email: "ada@example.com",
  question: "When does the next disc ship?",
};

function post(body: unknown) {
  return POST(
    new Request("http://localhost/api/contact", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
  );
}

const testRecipient = "qa.contact@example.com";

function enableDelivery() {
  vi.stubEnv("CONTACT_DELIVERY", "test");
  vi.stubEnv("CONTACT_TO", testRecipient);
}

beforeEach(() => {
  setEmailSender(null);
  clearContactRateLimits();
});

afterEach(() => {
  setEmailSender(null);
  clearContactRateLimits();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("FAQ accordions", () => {
  it("keeps 16 grouped questions and opens the first subscription item", () => {
    expect(faqItemCount()).toBe(16);
    render(<FaqRoute />);
    const first = screen.getByRole("button", { name: "How do I change, cancel or pause my subscription?" });
    expect(first).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText(/Once you have an account/)).toBeVisible();

    const second = screen.getByRole("button", { name: "Why does checkout show a $0.01 charge?" });
    expect(second).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(second);
    expect(second).toHaveAttribute("aria-expanded", "true");
    expect(first).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText(/processing placeholder/)).toBeVisible();

    fireEvent.click(first);
    expect(first).toHaveAttribute("aria-expanded", "false");
    expect(second).toHaveAttribute("aria-expanded", "true");
  });

  it("filters by topic and recovers from a search with no matches", () => {
    render(<FaqRoute />);
    fireEvent.click(screen.getByRole("button", { name: "Shipping & delivery" }));
    expect(screen.queryByRole("button", { name: "Can I call Choovie for help?" })).toBeNull();
    expect(screen.getByRole("button", { name: "Where do rentals ship from?" })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "All topics" }));
    fireEvent.change(screen.getByRole("searchbox", { name: "Search questions" }), { target: { value: "zzzz-no-match" } });
    expect(screen.getByText("No questions match your search.")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Show all questions" }));
    expect(screen.getByRole("button", { name: "Can I call Choovie for help?" })).toBeVisible();
  });

  it("uses the homepage sentences and links to the full FAQ", async () => {
    render(await Home());
    const faqLinks = screen.getAllByRole("link", { name: /see all faq/i });
    expect(faqLinks.length).toBeGreaterThan(0);
    for (const link of faqLinks) expect(link).toHaveAttribute("href", "/faq");
    const question = screen.getByRole("button", { name: homeFaq[0].question });
    expect(question).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText(/complete authority over your account/)).toBeVisible();
    expect(screen.queryByText(/Once you have an account, you can manage your subscription/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: homeFaq[1].question }));
    expect(screen.getByText("NO PAYMENT WILL BE TAKEN.")).toBeVisible();
    expect(filterFaq("bubble mailer", "all").flatMap((group) => group.items.map((item) => item.id))).toEqual(["packaging"]);
    for (const item of homeFaq) expect(faqById(item.sourceId)?.id).toBe(item.sourceId);
    expect(homeFaq.find((item) => item.id === "home-packaging")?.answer).toMatch(/cardboard box/);
    expect(faqById("packaging")?.answer).toMatch(/bubble mailer/);
    expect(faqById("packaging")?.answer).not.toMatch(/cardboard box/);
    expect(faqById("keep-rentals")?.answer).toMatch(/must return your current order/);
    expect(faqById("next-order")?.answer).toMatch(/on their way back/);
    expect(unresolvedFaqFacts.map((fact) => fact.id)).toEqual(["packaging", "reorder"]);
  });
});

describe("contact form", () => {
  it("requires name, email, and question before sending", () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    render(<FaqRoute />);
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    expect(screen.getByText("Enter your name.")).toBeVisible();
    expect(screen.getByText("Enter your email.")).toBeVisible();
    expect(screen.getByText("Enter your question.")).toBeVisible();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("keeps typed values and offers retry when sending fails", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ ok: false, error: "unavailable", message: unavailableMessage }), {
          status: 503,
          headers: { "content-type": "application/json" },
        }),
      ),
    );
    render(<FaqRoute />);
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: valid.name } });
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: valid.email } });
    fireEvent.change(screen.getByLabelText("Question"), { target: { value: valid.question } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));

    expect(await screen.findByRole("button", { name: "Try again" })).toBeEnabled();
    expect(screen.getByLabelText("Name")).toHaveValue(valid.name);
    expect(screen.getByLabelText("Email")).toHaveValue(valid.email);
    expect(screen.getByLabelText("Question")).toHaveValue(valid.question);
    expect(screen.getByRole("alert")).toHaveTextContent("not available");
    expect(screen.getByRole("alert").textContent).not.toMatch(/secure connection|4K-88219|2 hours/);
  });

  it("keeps the typed question and retries after a rejected send", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ ok: false, error: "failed", message: failedMessage }), {
          status: 502,
          headers: { "content-type": "application/json" },
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ ok: true }), {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
      );
    vi.stubGlobal("fetch", fetchMock);
    render(<FaqRoute />);
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: valid.name } });
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: valid.email } });
    fireEvent.change(screen.getByLabelText("Question"), { target: { value: valid.question } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    fireEvent.click(await screen.findByRole("button", { name: "Try again" }));
    await waitFor(() => expect(screen.getByText("Message sent")).toBeVisible());
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const sent = screen.getByText("Message sent").closest("div");
    expect(sent).toHaveTextContent(contactSentDetail);
    expect(sent?.textContent).not.toMatch(/customersupport|@gmail\.com|ticket|2 hours|4K-/);
  });

  it("ignores a second submit while the first request is sending", async () => {
    let resolveFetch: (value: Response) => void = () => {};
    const fetchMock = vi.fn(
      () =>
        new Promise<Response>((resolve) => {
          resolveFetch = resolve;
        }),
    );
    vi.stubGlobal("fetch", fetchMock);
    render(<FaqRoute />);
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: valid.name } });
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: valid.email } });
    fireEvent.change(screen.getByLabelText("Question"), { target: { value: valid.question } });
    const form = screen.getByRole("button", { name: "Send" }).closest("form")!;
    fireEvent.submit(form);
    fireEvent.submit(form);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    resolveFetch(new Response(JSON.stringify({ ok: false, error: "failed", message: "The mail provider rejected the message." }), { status: 502 }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Try again" })).toBeEnabled());
  });
});

describe("contact API", () => {
  function sender(result: { ok: true; id: string | null } | { ok: false; error: string } | Error) {
    const sent: EmailMessage[] = [];
    setEmailSender({
      async send(message) {
        sent.push(message);
        if (result instanceof Error) throw result;
        return result;
      },
    });
    return sent;
  }

  it("rejects empty, malformed, and oversized input", async () => {
    const empty = await post({ name: " ", email: "not-an-email", question: "" });
    expect(empty.status).toBe(400);
    const emptyBody = await empty.json();
    expect(emptyBody.ok).toBe(false);
    expect(emptyBody.errors.name).toMatch(/name/i);
    expect(emptyBody.errors.email).toMatch(/valid email/i);
    expect(emptyBody.errors.question).toMatch(/question/i);

    const oversized = await post({ name: "A".repeat(121), email: `${"a".repeat(250)}@b.co`, question: "Q".repeat(4001) });
    expect(oversized.status).toBe(400);
    const oversizedBody = await oversized.json();
    expect(oversizedBody.errors.name).toMatch(/120/);
    expect(oversizedBody.errors.email).toMatch(/254/);
    expect(oversizedBody.errors.question).toMatch(/4000/);
  });

  it("rejects a browser recipient override before any send", async () => {
    enableDelivery();
    const sent = sender({ ok: true, id: "should-not-send" });
    const response = await post({ ...valid, to: "customersupport@choovierentals.com", bcc: "other@example.com" });
    expect(response.status).toBe(400);
    const body = await response.json();
    expect(body.ok).toBe(false);
    expect(body.errors.form).toMatch(/recipient/i);
    expect(sent).toEqual([]);
    expect(JSON.stringify(body)).not.toMatch(/qa\.contact@example\.com/);
  });

  it("does not fall back to support when test configuration is missing or points at the company", async () => {
    const sent = sender({ ok: true, id: "should-not-send" });
    vi.stubEnv("CONTACT_DELIVERY", "");
    vi.stubEnv("CONTACT_TO", "");
    const missing = await post(valid);
    expect(missing.status).toBe(503);
    expect((await missing.json()).message).toBe(unavailableMessage);

    vi.stubEnv("CONTACT_DELIVERY", "test");
    vi.stubEnv("CONTACT_TO", "customersupport@choovierentals.com");
    const support = await post(valid);
    expect(support.status).toBe(503);

    vi.stubEnv("CONTACT_DELIVERY", "live");
    vi.stubEnv("CONTACT_TO", testRecipient);
    const live = await post(valid);
    expect(live.status).toBe(503);
    expect(sent).toEqual([]);
  });

  it("sends only to the configured test recipient and reports provider rejection", async () => {
    enableDelivery();
    const sent = sender({ ok: false, error: "Resend: re_secret_value refused customersupport@choovierentals.com" });
    const response = await post(valid);
    expect(response.status).toBe(502);
    const body = await response.json();
    expect(body).toEqual({ ok: false, error: "failed", message: failedMessage });
    expect(JSON.stringify(body)).not.toMatch(/re_secret_value|refused/);
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ to: testRecipient, replyTo: valid.email, subject: "Ask Choovie question" });
    expect(sent[0]?.text).toContain(valid.question);
    expect(sent[0]?.text).not.toContain("customersupport@choovierentals.com");
  });

  it("turns a thrown sender into a controlled failure", async () => {
    enableDelivery();
    sender(new Error("smtp down secret-token"));
    const thrown = await post(valid);
    expect(thrown.status).toBe(502);
    const body = await thrown.json();
    expect(body).toEqual({ ok: false, error: "failed", message: failedMessage });
    expect(JSON.stringify(body)).not.toMatch(/smtp down|secret-token/);
  });

  it("accepts a message only when the provider accepts it", async () => {
    enableDelivery();
    const sent = sender({ ok: true, id: "email_1" });
    const response = await post(valid);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true });
    expect(sent[0]?.to).toBe(testRecipient);
    expect(sent[0]?.replyTo).toBe(valid.email);
  });

  it("stops repeated sends for the same address without claiming success", async () => {
    enableDelivery();
    const sent = sender({ ok: true, id: "email_1" });
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const accepted = await post(valid);
      expect(accepted.status).toBe(200);
    }
    const limited = await post(valid);
    expect(limited.status).toBe(429);
    const body = await limited.json();
    expect(body.ok).toBe(false);
    expect(body.error).toBe("limited");
    expect(body.message).toMatch(/wait/i);
    expect(JSON.stringify(body)).not.toMatch(/qa\.contact@example\.com/);
    expect(sent).toHaveLength(3);
  });
});
