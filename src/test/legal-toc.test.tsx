import { act, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { LegalToc } from "../components/legal/LegalToc";
import { MockIntersectionObserver } from "./intersection-observer";

const items = [
  { id: "one", label: "1. One" },
  { id: "two", label: "2. Two" },
  { id: "three", label: "3. Three" },
];

function renderTocAndSections() {
  return render(
    <>
      <LegalToc items={items} />
      <section id="one" aria-label="One" />
      <section id="two" aria-label="Two" />
      <section id="three" aria-label="Three" />
    </>,
  );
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

beforeEach(() => {
  MockIntersectionObserver.instances.length = 0;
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

  it("observes the section elements", () => {
    renderTocAndSections();
    const observer = MockIntersectionObserver.instances.at(-1);
    expect(observer).toBeTruthy();
    expect(observer!.observed.size).toBe(items.length);
  });

  it("moves aria-current to the section that enters the viewport", () => {
    renderTocAndSections();
    act(() => {
      MockIntersectionObserver.instances.at(-1)!.trigger([
        { target: document.getElementById("two")!, isIntersecting: true, boundingClientRect: { top: 40 } },
      ]);
    });
    expect(currentTarget()).toBe("2. Two");
  });

  it("picks the topmost section when several are visible", () => {
    renderTocAndSections();
    act(() => {
      MockIntersectionObserver.instances.at(-1)!.trigger([
        { target: document.getElementById("three")!, isIntersecting: true, boundingClientRect: { top: 500 } },
        { target: document.getElementById("two")!, isIntersecting: true, boundingClientRect: { top: 40 } },
      ]);
    });
    expect(currentTarget()).toBe("2. Two");
  });

  it("keeps the current section when nothing intersects", () => {
    renderTocAndSections();
    act(() => {
      MockIntersectionObserver.instances.at(-1)!.trigger([
        { target: document.getElementById("one")!, isIntersecting: false, boundingClientRect: { top: -200 } },
      ]);
    });
    expect(currentTarget()).toBe("1. One");
  });
});
