import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ContactForm } from "@/components/faq/ContactForm";
import { contactMessages } from "@/lib/contact-fields";
import { SUPPORT_EMAIL } from "@/lib/support";

const valid = { name: "Ada Lovelace", email: "ada@example.com", question: "When does the next box ship?" };

afterEach(() => vi.unstubAllGlobals());

describe("contact form", () => {
  const fill = () => {
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: valid.name } });
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: valid.email } });
    fireEvent.change(screen.getByLabelText("Question"), { target: { value: valid.question } });
  };
  const send = () => fireEvent.click(screen.getByRole("button", { name: "Send question" }));
  const reply = (result: string, status = 200) => new Response(JSON.stringify({ result }), { status });

  it("says before and after that the question is saved here, no email is sent, and where real questions go", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(reply("saved")));
    render(<ContactForm />);
    expect(screen.getByText(/This form saves your question/)).toHaveTextContent(`No email is sent. For a question about a real rental, write to ${SUPPORT_EMAIL}.`);
    fill();
    send();
    const notice = (await screen.findByText("Question saved")).closest('[role="status"]');
    expect(notice).toHaveTextContent(contactMessages.saved);
    expect(notice).toHaveTextContent(SUPPORT_EMAIL);
    expect(screen.getByLabelText("Question")).toHaveValue("");
    expect(screen.queryByText(/sent to Choovie|we will reply|thank you/i)).toBeNull();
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
    expect(await screen.findByText(new RegExp(contactMessages.failed))).toBeVisible();
    expect(screen.getByLabelText("Question")).toHaveValue(valid.question);
    await waitFor(() => expect(screen.getByRole("button", { name: "Send question" })).toBeEnabled());
    send();
    expect(await screen.findByText(new RegExp(contactMessages.limited))).toBeVisible();
  });
});
