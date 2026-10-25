import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { FaqBrowser } from "../app/faq/faq-browser";

describe("FAQ accordion", () => {
  it("reveals the matching answer from the keyboard and hides other topics", () => {
    render(<FaqBrowser />);
    const change = screen.getByText("How do I change, cancel or pause my subscription?").closest("details");
    const shipping = screen.getByText("Is shipping included in my subscription?").closest("details");
    expect(change).not.toHaveAttribute("open");
    expect(screen.getByText(/manage your subscription in “My Account”/)).toBeInTheDocument();

    const summary = change?.querySelector("summary");
    expect(summary).toBeTruthy();
    summary?.focus();
    fireEvent.keyDown(summary!, { key: "Enter" });
    fireEvent.click(summary!);
    expect(change).toHaveAttribute("open");
    expect(screen.getByRole("img", { name: /subscription controls/i })).toHaveAttribute(
      "src",
      "/figma/faq/account-controls.webp",
    );

    fireEvent.click(screen.getByRole("button", { name: "Shipping & delivery" }));
    expect(screen.queryByText("How do I change, cancel or pause my subscription?")).not.toBeInTheDocument();
    expect(shipping).toBeInTheDocument();

    fireEvent.change(screen.getByRole("searchbox", { name: "Search questions" }), {
      target: { value: "late fee" },
    });
    expect(screen.getByText("What if USPS is delayed? Will I be charged a late fee?")).toBeInTheDocument();
    expect(screen.queryByText("Is shipping included in my subscription?")).not.toBeInTheDocument();
  });
});