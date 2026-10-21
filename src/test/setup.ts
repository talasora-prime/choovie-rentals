import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";
import { MockIntersectionObserver } from "./intersection-observer";

// Vitest runs without globals, so RTL can't register its own cleanup hook.
afterEach(cleanup);

// jsdom ships neither of these; the legal pages use both.
globalThis.IntersectionObserver = MockIntersectionObserver as unknown as typeof IntersectionObserver;

if (typeof window.matchMedia !== "function") {
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  })) as typeof window.matchMedia;
}
