import type { ReactNode } from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/contact/route";
import Home from "@/app/page";
import { CONTACT_RECIPIENT, failedMessage, setContactSender, unavailableMessage, type ContactMail } from "@/lib/contact-mail";
import { faqById, faqItemCount, filterFaq, homeFaq, unresolvedFaqFacts } from "@/lib/faq";

vi.mock("next/link", () => ({
  default: ({ href, className, children }: { href: string; className?: string; children?: ReactNode }) => (
    <a href={href} className={className}>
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

afterEach(() => {
  setContactSender(null);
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

  it("uses the homepage sentences and links to the full FAQ", () => {
    render(<Home />);
    const faqLinks = screen.getAllByRole("link", { name: /See All FAQ/ });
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
    expect(screen.getByText("Message sent").textContent).not.toMatch(/ticket|2 hours/);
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
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    const sending = await screen.findByRole("button", { name: "Sending..." });
    expect(sending).toBeDisabled();
    fireEvent.click(sending);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    resolveFetch(new Response(JSON.stringify({ ok: false, error: "failed", message: "The mail provider rejected the message." }), { status: 502 }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Try again" })).toBeEnabled());
  });
});

describe("contact API", () => {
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

  it("reports sender failure without claiming the message was sent", async () => {
    let received: ContactMail | null = null;
    setContactSender(async (mail) => {
      received = mail;
      return { status: "failed", message: "The mail provider rejected the message." };
    });
    const response = await post(valid);
    expect(response.status).toBe(502);
    const body = await response.json();
    expect(body).toEqual({ ok: false, error: "failed", message: "The mail provider rejected the message." });
    expect(received).toMatchObject({ to: CONTACT_RECIPIENT, replyTo: valid.email, name: valid.name });
  });

  it("returns unavailable from the default sender", async () => {
    const response = await post(valid);
    expect(response.status).toBe(503);
    const body = await response.json();
    expect(body.ok).toBe(false);
    expect(body.error).toBe("unavailable");
    expect(body.message).toBe(unavailableMessage);
    expect(body.message).not.toMatch(/secure connection|4K-88219|within 2 hours/);
  });

  it("turns a thrown or rejected sender into a controlled failure", async () => {
    setContactSender(() => Promise.reject(new Error("smtp down")));
    const rejected = await post(valid);
    expect(rejected.status).toBe(502);
    const rejectedBody = await rejected.json();
    expect(rejectedBody).toEqual({ ok: false, error: "failed", message: failedMessage });
    expect(JSON.stringify(rejectedBody)).not.toMatch(/smtp down/);

    setContactSender(() => {
      throw new Error("sender exploded");
    });
    const thrown = await post(valid);
    expect(thrown.status).toBe(502);
    const thrownBody = await thrown.json();
    expect(thrownBody).toEqual({ ok: false, error: "failed", message: failedMessage });
    expect(JSON.stringify(thrownBody)).not.toMatch(/sender exploded/);
  });

  it("accepts a message only when the sender reports sent", async () => {
    setContactSender(async () => ({ status: "sent" }));
    const response = await post(valid);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true });
  });
});
