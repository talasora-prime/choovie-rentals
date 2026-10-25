import type { ReactNode } from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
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

beforeEach(() => {
  sessionStorage.clear();
  refresh.mockClear();
  push.mockClear();
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ lines: [], count: 0 }) })),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function cartResponse(body: unknown, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => body };
}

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

  it("shows the demo date as Release date and omits the original listing", async () => {
    render(await TitleDetail({ params: Promise.resolve({ slug: "made" }) }));
    expect(screen.queryByRole("link", { name: /original listing/i })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "← Back to Movies" })).toHaveAttribute("href", "/product-type/movies");
    expect(screen.getByRole("link", { name: "Johnny Handsome (1989)" })).toHaveAttribute("href", "/product/johnny-handsome");
    expect(screen.queryByText(/Native design preview/)).not.toBeInTheDocument();
    expect(screen.queryByText(/simulated/)).not.toBeInTheDocument();
    expect(screen.getAllByText("Release date").length).toBeGreaterThan(0);
    expect(screen.getAllByText("09/15/2026").length).toBeGreaterThan(0);
    expect(screen.queryByText("Catalog date")).not.toBeInTheDocument();
  });

  it("does not invent a release date for titles that have no demo catalog date", async () => {
    render(await TitleDetail({ params: Promise.resolve({ slug: "night-harbor" }) }));
    expect(screen.getAllByText("Release date").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Not in this sample").length).toBeGreaterThan(0);
    expect(screen.queryByText("09/15/2026")).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /original listing/i })).not.toBeInTheDocument();
    const { unmount } = render(await TitleDetail({ params: Promise.resolve({ slug: "little-nicky" }) }));
    expect(screen.queryByText("11/10/2000")).not.toBeInTheDocument();
    expect(screen.getAllByRole("heading", { name: "Little Nicky (2000)" }).length).toBeGreaterThan(0);
    unmount();
    render(await TitleDetail({ params: Promise.resolve({ slug: "johnny-handsome" }) }));
    expect(screen.getAllByRole("heading", { name: "Johnny Handsome (1989)" }).length).toBeGreaterThan(0);
    expect(screen.getAllByText("No format is available for this sample yet.").length).toBeGreaterThan(0);
  });

  it("leaves a title with no formats unavailable", async () => {
    render(await TitleDetail({ params: Promise.resolve({ slug: "johnny-handsome" }) }));
    expect(screen.getAllByText("No format is available for this sample yet.")).toHaveLength(2);
    const buttons = screen.getAllByRole("button", { name: /add to cart/i });
    expect(buttons).toHaveLength(2);
    for (const button of buttons) expect(button).toBeDisabled();
    for (const button of screen.getAllByRole("button", { name: "Add to Movie Queue" })) expect(button).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Added to Cart" })).not.toBeInTheDocument();
  });

  it("lists every Made related title without inventing formats", () => {
    const related = (findTitle("made")?.related ?? []).map((slug) => findTitle(slug));
    expect(related.map((title) => title?.slug)).toEqual([
      "johnny-handsome",
      "undisputed",
      "eddington",
      "a-bridge-too-far",
      "night-of-the-juggler",
      "toy-story-5",
    ]);
    for (const title of related) {
      expect(title).toBeTruthy();
      expect(title?.formats).toEqual([]);
    }
  });
});

describe("title actions", () => {
  it("uses the opened title's format after leaving the previous title", async () => {
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      if (init?.method === "POST") {
        return cartResponse({ line: { title: "Glasshouse", format: "Blu-Ray" }, count: 1, alreadyPresent: false });
      }
      return cartResponse({ lines: [], count: 0 });
    });
    vi.stubGlobal("fetch", fetchMock);
    const { rerender } = render(
      <TitleFormatProvider slug="made" formats={["4K UHD", "Blu-Ray"]}>
        <TitleActions slug="made" formats={["4K UHD", "Blu-Ray"]} />
      </TitleFormatProvider>,
    );
    expect(screen.getByRole("radio", { name: "4k UHD", checked: true })).toBeInTheDocument();
    rerender(
      <TitleFormatProvider slug="glasshouse" formats={["Blu-Ray", "DVD"]}>
        <TitleActions slug="glasshouse" formats={["Blu-Ray", "DVD"]} />
      </TitleFormatProvider>,
    );
    expect(screen.getByRole("radio", { name: "Blu-Ray", checked: true })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Add to Cart" }));
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/cart",
        expect.objectContaining({ body: JSON.stringify({ slug: "glasshouse", format: "Blu-Ray" }) }),
      );
    });
  });

  it("keeps add disabled when a formatted title is replaced by one with no formats", () => {
    const { rerender } = render(
      <TitleFormatProvider slug="made" formats={["4K UHD", "Blu-Ray"]}>
        <TitleActions slug="made" formats={["4K UHD", "Blu-Ray"]} />
      </TitleFormatProvider>,
    );
    rerender(
      <TitleFormatProvider slug="undisputed" formats={[]}>
        <TitleActions slug="undisputed" formats={[]} />
      </TitleFormatProvider>,
    );
    expect(screen.getByText("No format is available for this sample yet.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add to Cart" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Add to Movie Queue" })).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Added to Cart" })).not.toBeInTheDocument();
  });

  it("adds the selected format and sends a logged-out shopper to account", async () => {
    const fetchMock = vi.fn(async () => ({ status: 401, ok: false, json: async () => ({ code: "unauthenticated" }) }));
    vi.stubGlobal("fetch", fetchMock);
    render(<TitleActions slug="made" formats={["4K UHD", "Blu-Ray"]} />);
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(push).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Add to Cart" }));
    await screen.findByRole("button", { name: "Add to Cart" });
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/cart",
      expect.objectContaining({ body: JSON.stringify({ slug: "made", format: "4K UHD" }) }),
    );
    expect(push).toHaveBeenCalledTimes(1);
    expect(push).toHaveBeenCalledWith("/my-account?next=%2Fproduct%2Fmade");
    expect(refresh).not.toHaveBeenCalled();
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
    expect(screen.getByRole("button", { name: "Add to Cart" })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "4k UHD", checked: true })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "Blu-Ray" })).toBeInTheDocument();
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
    fireEvent.click(screen.getAllByText("Blu-Ray")[0]);
    const selected = screen.getAllByRole("radio", { checked: true });
    expect(selected.map((radio) => radio.getAttribute("value"))).toEqual(["Blu-Ray", "Blu-Ray"]);
    for (const label of screen.getAllByText("Blu-Ray").map((node) => node.closest("label"))) {
      expect(label?.className).toContain("border-gold");
      expect(label?.className).toContain("bg-[#362621]");
      expect(label?.className).toContain("text-gold");
      expect(label?.className).toContain("outline-offset-2");
      expect(label?.className).toContain("outline-gold-soft");
    }
    for (const label of screen.getAllByText("4k UHD").map((node) => node.closest("label"))) {
      const names = new Set(label?.className.split(/\s+/) ?? []);
      expect(names.has("border-gold")).toBe(false);
      expect(names.has("bg-[#362621]")).toBe(false);
      expect(names.has("text-gold")).toBe(false);
      expect(names.has("hover:border-gold")).toBe(true);
    }
    fireEvent.click(screen.getAllByRole("button", { name: "Add to Cart" })[0]);
    expect(await screen.findAllByText("Blu-Ray was added to your cart.")).toHaveLength(2);
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/cart",
      expect.objectContaining({ body: JSON.stringify({ slug: "made", format: "Blu-Ray" }) }),
    );
    fireEvent.click(screen.getAllByText("4k UHD")[0]);
    expect(screen.queryByText("Blu-Ray was added to your cart.")).not.toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Add to Cart" })).toHaveLength(2);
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
    const fetchMock = vi.fn((_url: string, init?: RequestInit) => {
      if (init?.method === "POST") {
        return new Promise((resolve) => {
          release = resolve;
        });
      }
      return Promise.resolve(cartResponse({ lines: [], count: 0 }));
    });
    vi.stubGlobal("fetch", fetchMock);
    render(
      <TitleFormatProvider slug="made" formats={["4K UHD", "Blu-Ray"]}>
        <TitleActions slug="made" formats={["4K UHD", "Blu-Ray"]} />
      </TitleFormatProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Add to Cart" }));
    fireEvent.click(screen.getByText("Blu-Ray"));
    release(cartResponse({ line: { id: "line-1", title: "Made", format: "4K UHD" }, count: 1 }));
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/cart",
      expect.objectContaining({ body: JSON.stringify({ slug: "made", format: "4K UHD" }) }),
    );
    await waitFor(() => {
      expect(screen.queryByText(/in your cart/)).not.toBeInTheDocument();
    });
    expect(screen.getByRole("radio", { name: "Blu-Ray", checked: true })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add to Cart" })).toBeEnabled();
    fireEvent.click(screen.getByText("4k UHD"));
    expect(screen.getByRole("button", { name: "Added to Cart" })).toBeEnabled();
    expect(screen.queryByText(/in your cart/)).not.toBeInTheDocument();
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

  it("uses Add to Cart and Blu-Ray on desktop and mobile", () => {
    render(
      <TitleFormatProvider slug="made" formats={["4K UHD", "Blu-Ray"]}>
        <TitleActions slug="made" formats={["4K UHD", "Blu-Ray"]} layout="mobile" />
        <TitleActions slug="made" formats={["4K UHD", "Blu-Ray"]} layout="desktop" />
      </TitleFormatProvider>,
    );
    const adds = screen.getAllByRole("button", { name: "Add to Cart" });
    expect(adds).toHaveLength(2);
    for (const button of adds) expect(button).toBeEnabled();
    expect(screen.getAllByRole("radio", { name: "Blu-Ray" })).toHaveLength(2);
    expect(screen.queryByRole("radio", { name: "Blu-ray" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add to cart" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Added to Cart" })).not.toBeInTheDocument();
    const selected = screen.getAllByRole("radio", { name: "4k UHD" })[0];
    selected.focus();
    expect(document.activeElement).toBe(selected);
    expect(selected.closest("label")?.className).toContain("outline-gold-soft");
  });

  it("sends the canonical format to the movie queue without marking the cart", async () => {
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      if (init?.method === "POST") return cartResponse({});
      return cartResponse({ lines: [], count: 0 });
    });
    vi.stubGlobal("fetch", fetchMock);
    render(
      <TitleFormatProvider slug="made" formats={["4K UHD", "Blu-Ray"]}>
        <TitleActions slug="made" formats={["4K UHD", "Blu-Ray"]} />
      </TitleFormatProvider>,
    );
    fireEvent.click(screen.getByText("Blu-Ray"));
    fireEvent.click(screen.getByRole("button", { name: "Add to Movie Queue" }));
    expect(await screen.findByRole("status")).toHaveTextContent("Blu-Ray is in your movie queue.");
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/queue",
      expect.objectContaining({ body: JSON.stringify({ slug: "made", format: "Blu-Ray" }) }),
    );
    expect(screen.getByRole("button", { name: "Add to Cart" })).toBeEnabled();
    expect(screen.queryByRole("button", { name: "Added to Cart" })).not.toBeInTheDocument();
  });

  it("shows Added to Cart, the cart icon, and the new-add sentence", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init?: RequestInit) => {
        if (init?.method === "POST") {
          return cartResponse({ line: { title: "Made", format: "4K UHD" }, count: 1, alreadyPresent: false });
        }
        return cartResponse({ lines: [], count: 0 });
      }),
    );
    render(
      <TitleFormatProvider slug="made" formats={["4K UHD", "Blu-Ray"]}>
        <TitleActions slug="made" formats={["4K UHD", "Blu-Ray"]} layout="mobile" />
        <TitleActions slug="made" formats={["4K UHD", "Blu-Ray"]} layout="desktop" />
      </TitleFormatProvider>,
    );
    fireEvent.click(screen.getAllByRole("button", { name: "Add to Cart" })[0]);
    const added = await screen.findAllByRole("button", { name: "Added to Cart" });
    expect(added).toHaveLength(2);
    for (const button of added) expect(button.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
    expect(screen.getAllByRole("status").map((node) => node.textContent)).toEqual([
      "Made (4K UHD) was added to your cart.",
      "Made (4K UHD) was added to your cart.",
    ]);
    expect(refresh).toHaveBeenCalled();
    fireEvent.click(screen.getAllByText("Blu-Ray")[0]);
    expect(screen.queryByText("Made (4K UHD) was added to your cart.")).not.toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Add to Cart" })).toHaveLength(2);
    fireEvent.click(screen.getAllByText("4k UHD")[0]);
    expect(screen.getAllByRole("button", { name: "Added to Cart" })).toHaveLength(2);
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("uses the server title and canonical format when the disc is already in the cart", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init?: RequestInit) => {
        if (init?.method === "POST") {
          return cartResponse({ line: { title: "Made", format: "Blu-Ray" }, count: 1, alreadyPresent: true });
        }
        return cartResponse({ lines: [], count: 0 });
      }),
    );
    render(
      <TitleFormatProvider slug="made" formats={["4K UHD", "Blu-Ray"]}>
        <TitleActions slug="made" formats={["4K UHD", "Blu-Ray"]} layout="mobile" />
        <TitleActions slug="made" formats={["4K UHD", "Blu-Ray"]} layout="desktop" />
      </TitleFormatProvider>,
    );
    fireEvent.click(screen.getAllByText("Blu-Ray")[0]);
    fireEvent.click(screen.getAllByRole("button", { name: "Add to Cart" })[0]);
    expect(await screen.findAllByText("Made (Blu-Ray) is already in your cart.")).toHaveLength(2);
    const added = screen.getAllByRole("button", { name: "Added to Cart" });
    expect(added).toHaveLength(2);
    for (const button of added) expect(button.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
    expect(screen.queryByText(/was added to your cart/)).not.toBeInTheDocument();
  });

  it("does not treat a line id as a duplicate when alreadyPresent is absent", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init?: RequestInit) => {
        if (init?.method === "POST") return cartResponse({ line: { id: "line-9", title: "Made", format: "4K UHD" }, count: 1 });
        return cartResponse({ lines: [], count: 0 });
      }),
    );
    render(<TitleActions slug="made" formats={["4K UHD", "Blu-Ray"]} />);
    fireEvent.click(screen.getByRole("button", { name: "Add to Cart" }));
    expect(await screen.findByRole("status")).toHaveTextContent("Made (4K UHD) was added to your cart.");
    expect(screen.queryByText(/already in your cart/)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Added to Cart" }).querySelector("svg")).toHaveAttribute("aria-hidden", "true");
  });

  it("shows Added to Cart for a format the cart read already contains", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => cartResponse({ lines: [{ slug: "made", title: "Made", format: "Blu-Ray" }], count: 1 })),
    );
    render(
      <TitleFormatProvider slug="made" formats={["4K UHD", "Blu-Ray"]}>
        <TitleActions slug="made" formats={["4K UHD", "Blu-Ray"]} layout="mobile" />
        <TitleActions slug="made" formats={["4K UHD", "Blu-Ray"]} layout="desktop" />
      </TitleFormatProvider>,
    );
    expect(screen.getAllByRole("button", { name: "Add to Cart" })[0]).toBeEnabled();
    fireEvent.click(screen.getAllByText("Blu-Ray")[0]);
    const added = await screen.findAllByRole("button", { name: "Added to Cart" });
    expect(added).toHaveLength(2);
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  function restoredPageShow(persisted: boolean) {
    window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted }));
  }

  it("clears Added to Cart when a restored page no longer has that disc", async () => {
    let lines: { slug: string; title: string; format: string }[] = [{ slug: "made", title: "Made", format: "Blu-Ray" }];
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => cartResponse({ lines, count: lines.length })),
    );
    render(
      <TitleFormatProvider slug="made" formats={["4K UHD", "Blu-Ray"]}>
        <TitleActions slug="made" formats={["4K UHD", "Blu-Ray"]} layout="mobile" />
        <TitleActions slug="made" formats={["4K UHD", "Blu-Ray"]} layout="desktop" />
      </TitleFormatProvider>,
    );
    fireEvent.click(screen.getAllByText("Blu-Ray")[0]);
    expect(await screen.findAllByRole("button", { name: "Added to Cart" })).toHaveLength(2);
    lines = [];
    restoredPageShow(true);
    await waitFor(() => {
      expect(screen.getAllByRole("button", { name: "Add to Cart" })).toHaveLength(2);
    });
    expect(screen.queryByRole("button", { name: "Added to Cart" })).not.toBeInTheDocument();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("clears a restored page when the cart read is signed out", async () => {
    let status = 200;
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => cartResponse(status === 200 ? { lines: [{ slug: "made", format: "Blu-Ray" }], count: 1 } : { error: "Sign in to continue." }, status)),
    );
    render(<TitleActions slug="made" formats={["4K UHD", "Blu-Ray"]} />);
    fireEvent.click(screen.getByText("Blu-Ray"));
    expect(await screen.findByRole("button", { name: "Added to Cart" })).toBeEnabled();
    status = 401;
    restoredPageShow(true);
    expect(await screen.findByRole("button", { name: "Add to Cart" })).toBeEnabled();
    expect(push).not.toHaveBeenCalled();
  });

  it("keeps Added to Cart when the restored page still has the disc and drops the old sentence", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init?: RequestInit) => {
        if (init?.method === "POST") return cartResponse({ line: { title: "Made", format: "Blu-Ray" }, count: 1, alreadyPresent: false });
        return cartResponse({ lines: [{ slug: "made", title: "Made", format: "Blu-Ray" }], count: 1 });
      }),
    );
    render(
      <TitleFormatProvider slug="made" formats={["4K UHD", "Blu-Ray"]}>
        <TitleActions slug="made" formats={["4K UHD", "Blu-Ray"]} />
      </TitleFormatProvider>,
    );
    fireEvent.click(screen.getByText("Blu-Ray"));
    fireEvent.click(screen.getByRole("button", { name: "Add to Cart" }));
    expect(await screen.findByText("Made (Blu-Ray) was added to your cart.")).toBeInTheDocument();
    restoredPageShow(true);
    await waitFor(() => expect(screen.queryByRole("status")).not.toBeInTheDocument());
    expect(screen.getByRole("button", { name: "Added to Cart" })).toBeEnabled();
  });

  it("does not reread the cart for a pageshow that is not a restoration", async () => {
    const fetchMock = vi.fn(async () => cartResponse({ lines: [{ slug: "made", format: "Blu-Ray" }], count: 1 }));
    vi.stubGlobal("fetch", fetchMock);
    render(<TitleActions slug="made" formats={["4K UHD", "Blu-Ray"]} />);
    fireEvent.click(screen.getByText("Blu-Ray"));
    expect(await screen.findByRole("button", { name: "Added to Cart" })).toBeEnabled();
    const calls = fetchMock.mock.calls.length;
    restoredPageShow(false);
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(fetchMock.mock.calls.length).toBe(calls);
    expect(screen.getByRole("button", { name: "Added to Cart" })).toBeEnabled();
  });

  it("leaves Added to Cart in place when the restored cart read fails", async () => {
    let fail = false;
    const fetchMock = vi.fn(async () => {
      if (fail) throw new Error("offline");
      return cartResponse({ lines: [{ slug: "made", format: "Blu-Ray" }], count: 1 });
    });
    vi.stubGlobal("fetch", fetchMock);
    render(<TitleActions slug="made" formats={["4K UHD", "Blu-Ray"]} />);
    fireEvent.click(screen.getByText("Blu-Ray"));
    expect(await screen.findByRole("button", { name: "Added to Cart" })).toBeEnabled();
    fail = true;
    const calls = fetchMock.mock.calls.length;
    restoredPageShow(true);
    await waitFor(() => expect(fetchMock.mock.calls.length).toBeGreaterThan(calls));
    expect(screen.getByRole("button", { name: "Added to Cart" })).toBeEnabled();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("still offers add when the cart read fails", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("offline");
      }),
    );
    render(
      <TitleFormatProvider slug="made" formats={["4K UHD", "Blu-Ray"]}>
        <TitleActions slug="made" formats={["4K UHD", "Blu-Ray"]} layout="mobile" />
        <TitleActions slug="made" formats={["4K UHD", "Blu-Ray"]} layout="desktop" />
      </TitleFormatProvider>,
    );
    await waitFor(() => {
      expect(screen.getAllByRole("button", { name: "Add to Cart" })).toHaveLength(2);
    });
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    expect(push).not.toHaveBeenCalled();
  });
});
