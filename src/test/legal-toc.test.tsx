import { act, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LegalToc } from "../components/legal/LegalToc";

const items = [
  { id: "one", label: "1. One" },
  { id: "two", label: "2. Two" },
  { id: "three", label: "3. Three" },
];

// jsdom has no layout, so every section reports top: 0 unless we say otherwise.
// Set each section's distance from the top of the window.
function setTops(tops: Record<string, number>) {
  for (const [id, top] of Object.entries(tops)) {
    const el = document.getElementById(id)!;
    el.getBoundingClientRect = () =>
      ({ top, bottom: top + 300, left: 0, right: 0, width: 0, height: 300, x: 0, y: top, toJSON: () => ({}) }) as DOMRect;
  }
}

function renderTocAndSections(initialTops = { one: 300, two: 700, three: 1100 }) {
  // Position the sections before LegalToc mounts, because it measures once on mount.
  const sections = items.map((i) => {
    const el = document.createElement("section");
    el.id = i.id;
    el.setAttribute("aria-label", i.label);
    document.body.appendChild(el);
    return el;
  });
  setTops(initialTops);
  const view = render(<LegalToc items={items} />);
  return { ...view, sections };
}

function tocNav() {
  return screen.getByRole("navigation", { name: "Table of contents" });
}

function currentTarget(): string | null {
  const active = within(tocNav())
    .getAllByRole("link")
    .find((a) => a.getAttribute("aria-current") === "location");
  return active?.textContent ?? null;
}

async function scrollNow() {
  await act(async () => {
    window.dispatchEvent(new Event("scroll"));
    await new Promise((r) => requestAnimationFrame(() => r(null)));
  });
}

function setScroll(y: number) {
  Object.defineProperty(window, "scrollY", { value: y, configurable: true });
}

beforeEach(() => {
  vi.spyOn(window, "scrollTo").mockImplementation(() => {});
  Object.defineProperty(window, "innerHeight", { value: 800, configurable: true });
  Object.defineProperty(document.documentElement, "scrollHeight", { value: 3000, configurable: true });
  setScroll(0);
});

afterEach(() => {
  document.body.innerHTML = "";
  vi.restoreAllMocks();
});

describe("LegalToc", () => {
  it("renders one link per TOC entry", () => {
    renderTocAndSections();
    expect(within(tocNav()).getAllByRole("link")).toHaveLength(items.length);
  });

  it("marks the first section active before anything scrolls", () => {
    renderTocAndSections();
    expect(currentTarget()).toBe("1. One");
  });

  it("moves aria-current to the section that reaches the top of the page", async () => {
    renderTocAndSections();
    setTops({ one: -400, two: 40, three: 500 });
    await scrollNow();
    expect(currentTarget()).toBe("2. Two");
  });

  it("picks the last section whose top has passed the line, never skipping one", async () => {
    renderTocAndSections();
    // Sections 1 and 2 are both above the line and 3 is still below it.
    setTops({ one: -900, two: -100, three: 600 });
    await scrollNow();
    expect(currentTarget()).toBe("2. Two");
  });

  it("keeps the first section when nothing has passed the line", async () => {
    renderTocAndSections();
    setTops({ one: 500, two: 900, three: 1300 });
    await scrollNow();
    expect(currentTarget()).toBe("1. One");
  });

  it("selects the last item when the page is scrolled to the bottom", async () => {
    renderTocAndSections();
    setTops({ one: -2000, two: -1500, three: 400 });
    setScroll(2200); // 800 window + 2200 scroll reaches the 3000 page height
    await scrollNow();
    expect(currentTarget()).toBe("3. Three");
  });

  it("highlights a clicked item immediately", async () => {
    renderTocAndSections();
    await act(async () => {
      within(tocNav()).getByRole("link", { name: "3. Three" }).click();
    });
    expect(currentTarget()).toBe("3. Three");
  });

  it("keeps every section link available without a collapse control", () => {
    renderTocAndSections();
    expect(within(tocNav()).queryByRole("button", { name: "Hide sections" })).not.toBeInTheDocument();
    expect(within(tocNav()).getAllByRole("link")).toHaveLength(items.length);
  });
});
