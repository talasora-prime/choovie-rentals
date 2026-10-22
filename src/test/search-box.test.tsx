import type { ReactNode } from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const push = vi.hoisted(() => vi.fn());

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push }),
}));

vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    ...rest
  }: {
    href: string;
    children?: ReactNode;
    role?: string;
    "aria-selected"?: boolean;
  }) => (
    <a href={href} role={rest.role} aria-selected={rest["aria-selected"]}>
      {children}
    </a>
  ),
}));

import { SearchBox } from "../components/search/SearchBox";

function jsonResponse(body: unknown, ok = true) {
  return { ok, status: ok ? 200 : 500, json: async () => body };
}

beforeEach(() => {
  push.mockReset();
  vi.stubGlobal("fetch", vi.fn());
});

function typeQuery(text: string) {
  render(<SearchBox />);
  const input = screen.getByRole("combobox", { name: "Search titles" });
  fireEvent.change(input, { target: { value: text } });
  return input;
}

describe("SearchBox", () => {
  it("does not search until two characters are typed", () => {
    typeQuery("b");
    expect(fetch).not.toHaveBeenCalled();
    expect(screen.queryByText("Searching…")).not.toBeInTheDocument();
  });

  it("shows the empty state", async () => {
    vi.mocked(fetch).mockResolvedValue(jsonResponse({ items: [], total: 0 }) as Response);
    typeQuery("zz");
    expect(await screen.findByRole("button", { name: "Clear search" })).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("No titles found");
  });

  it("shows an error and retries", async () => {
    vi.mocked(fetch).mockResolvedValue(jsonResponse({}, false) as Response);
    typeQuery("br");
    expect(await screen.findByRole("button", { name: "Try again" })).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Search is unavailable");
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
  });

  it("offers show more and opens the chosen title with the keyboard", async () => {
    vi.mocked(fetch).mockResolvedValue(
      jsonResponse({
        items: [{ slug: "made", name: "Made", url: "/product/made", poster: ["#111", "#222"] }],
        total: 4,
      }) as Response,
    );
    const input = typeQuery("ma");
    expect(await screen.findByRole("option", { name: "Made" })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "Show more" })).toHaveAttribute("href", "/product-type/movies?s=ma");
    fireEvent.keyDown(input, { key: "ArrowDown" });
    fireEvent.submit(input.closest("form")!);
    expect(push).toHaveBeenCalledWith("/product/made");
  });

  it("closes the panel on escape", async () => {
    vi.mocked(fetch).mockResolvedValue(jsonResponse({ items: [], total: 0 }) as Response);
    const input = typeQuery("zz");
    expect(await screen.findByRole("button", { name: "Clear search" })).toBeInTheDocument();
    fireEvent.keyDown(input, { key: "Escape" });
    expect(screen.queryByRole("button", { name: "Clear search" })).not.toBeInTheDocument();
  });
});
