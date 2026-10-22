import type { ReactNode } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import TitleDetail from "@/app/product/[slug]/page";
import { TitleActions, TitleFormatProvider } from "@/components/title/TitleActions";
import { findTitle } from "@/lib/catalog";

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children?: ReactNode; className?: string }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

const refresh = vi.fn();
const push = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh, push }),
}));

describe("Made sample", () => {
  it("uses the film year and a separate demo catalog date", () => {
    const made = findTitle("made");
    expect(made?.year).toBe(2001);
    expect(made?.catalogDate).toBe("2026-09-15");
    expect(made?.formats).toEqual(["4K UHD", "Blu-Ray"]);
    expect(made?.trailerUrl).toBe("https://www.youtube.com/watch?v=b5WMY-nVAg0");
    expect(made?.listingUrl).toBe("https://www.choovierentals.com/product/made/");
    expect(findTitle("paper-moons")?.listingUrl).toBeUndefined();
    expect(made?.related).toContain("johnny-handsome");
  });

  it("links the supplied Made listing with the desktop and mobile labels", async () => {
    render(await TitleDetail({ params: Promise.resolve({ slug: "made" }) }));
    const desktop = screen.getByRole("link", { name: "View original listing on Choovie" });
    const mobile = screen.getByRole("link", { name: "View original listing" });
    for (const link of [desktop, mobile]) {
      expect(link).toHaveAttribute("href", "https://www.choovierentals.com/product/made/");
      expect(link).toHaveAttribute("target", "_blank");
      expect(link).toHaveAttribute("rel", "noreferrer");
    }
    expect(screen.queryByText(/Native design preview/)).not.toBeInTheDocument();
    expect(screen.queryByText(/simulated/)).not.toBeInTheDocument();
  });
});

describe("title actions", () => {
  it("adds the selected format and sends a logged-out shopper to account", async () => {
    const fetchMock = vi.fn(async () => ({ status: 401, ok: false, json: async () => ({ code: "unauthenticated" }) }));
    vi.stubGlobal("fetch", fetchMock);
    render(<TitleActions slug="made" formats={["4K UHD", "Blu-Ray"]} />);
    fireEvent.click(screen.getByRole("button", { name: "Add to Cart" }));
    await screen.findByRole("button", { name: "Add to Cart" });
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/cart",
      expect.objectContaining({ body: JSON.stringify({ slug: "made", format: "4K UHD" }) }),
    );
    expect(push).toHaveBeenCalledWith("/my-account?next=%2Fproduct%2Fmade");
    expect(screen.getByText("Choose your preferred format")).toBeInTheDocument();
    expect(screen.queryByText(/rental price/i)).not.toBeInTheDocument();
  });

  it("uses the mobile frame's format and action labels", () => {
    render(
      <TitleFormatProvider slug="made" formats={["4K UHD", "Blu-Ray"]}>
        <TitleActions slug="made" formats={["4K UHD", "Blu-Ray"]} trailerUrl="https://www.youtube.com/watch?v=b5WMY-nVAg0" layout="mobile" />
      </TitleFormatProvider>,
    );
    expect(screen.getByText("Movie format")).toBeInTheDocument();
    expect(screen.getByText("Movie actions")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add to cart" })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "4k UHD", checked: true })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "Blu-ray" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Play Trailer" }).querySelector("svg")).toBeNull();
    expect(screen.queryByText("Choose your preferred format")).not.toBeInTheDocument();
  });

  it("keeps one selected format across the mobile and desktop copies", async () => {
    const fetchMock = vi.fn(async () => ({ status: 200, ok: true, json: async () => ({ line: { id: "line-1" } }) }));
    vi.stubGlobal("fetch", fetchMock);
    sessionStorage.setItem("choovie-format:paper-moons", "DVD");
    const { unmount } = render(
      <TitleFormatProvider slug="made" formats={["4K UHD", "Blu-Ray"]}>
        <TitleActions slug="made" formats={["4K UHD", "Blu-Ray"]} layout="mobile" />
        <TitleActions slug="made" formats={["4K UHD", "Blu-Ray"]} layout="desktop" />
      </TitleFormatProvider>,
    );
    const names = new Set(screen.getAllByRole("radio").map((radio) => radio.getAttribute("name")));
    expect(names.size).toBe(2);
    fireEvent.click(screen.getByText("Blu-Ray"));
    const selected = screen.getAllByRole("radio", { checked: true });
    expect(selected.map((radio) => radio.getAttribute("value"))).toEqual(["Blu-Ray", "Blu-Ray"]);
    for (const label of [...screen.getAllByText("Blu-ray"), ...screen.getAllByText("Blu-Ray")].map((node) => node.closest("label"))) {
      expect(label?.className).toContain("border-gold");
    }
    expect(screen.getAllByText("4k UHD").map((node) => node.closest("label")?.className).join(" ")).not.toContain("border-gold");
    fireEvent.click(screen.getAllByRole("button", { name: "Add to Cart" })[0]);
    await screen.findByText("Blu-Ray is in your cart.");
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/cart",
      expect.objectContaining({ body: JSON.stringify({ slug: "made", format: "Blu-Ray" }) }),
    );
    fireEvent.click(screen.getAllByText("4k UHD")[0]);
    expect(screen.queryByText("Blu-Ray is in your cart.")).not.toBeInTheDocument();
    unmount();

    render(
      <TitleFormatProvider slug="paper-moons" formats={["Blu-Ray", "DVD"]}>
        <TitleActions slug="paper-moons" formats={["Blu-Ray", "DVD"]} />
      </TitleFormatProvider>,
    );
    expect(await screen.findByRole("radio", { name: "DVD", checked: true })).toBeInTheDocument();
  });

  it("keeps the in-flight add on the format that was clicked", async () => {
    let release: (value: { status: number; ok: boolean; json: () => Promise<unknown> }) => void = () => {};
    const fetchMock = vi.fn(
      () =>
        new Promise((resolve) => {
          release = resolve;
        }),
    );
    vi.stubGlobal("fetch", fetchMock);
    render(
      <TitleFormatProvider slug="made" formats={["4K UHD", "Blu-Ray"]}>
        <TitleActions slug="made" formats={["4K UHD", "Blu-Ray"]} />
      </TitleFormatProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Add to Cart" }));
    fireEvent.click(screen.getByText("Blu-Ray"));
    release({ status: 200, ok: true, json: async () => ({ line: { id: "line-1" } }) });
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/cart",
      expect.objectContaining({ body: JSON.stringify({ slug: "made", format: "4K UHD" }) }),
    );
    expect(screen.queryByText("4K UHD is in your cart.")).not.toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "Blu-Ray", checked: true })).toBeInTheDocument();
  });

  it("still selects a format when session storage is blocked", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    render(
      <TitleFormatProvider slug="made" formats={["4K UHD", "Blu-Ray"]}>
        <TitleActions slug="made" formats={["4K UHD", "Blu-Ray"]} />
      </TitleFormatProvider>,
    );
    fireEvent.click(screen.getByText("Blu-Ray"));
    expect(screen.getByRole("radio", { name: "Blu-Ray", checked: true })).toBeInTheDocument();
  });

  it("shows an error that can be retried", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ status: 400, ok: false, json: async () => ({ error: "That format is not available." }) })));
    render(<TitleActions slug="made" formats={["4K UHD"]} />);
    fireEvent.click(screen.getByRole("button", { name: "Add to Cart" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("That format is not available.");
    expect(screen.getByRole("button", { name: "Add to Cart" })).toBeEnabled();
  });
});
