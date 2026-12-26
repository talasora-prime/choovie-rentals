import { fireEvent, render, screen } from "@testing-library/react";
import { existsSync } from "node:fs";
import { expect, it, vi } from "vitest";
import ErrorPage from "@/app/error";
import NotFound from "@/app/not-found";
import TitleNotFound from "@/app/product/[slug]/not-found";

vi.mock("next/headers", () => ({ headers: async () => new Headers({ "x-old-title": encodeURIComponent("wall·e") }) }));

it("fills the search with the title an old link asked for", async () => {
  render(await TitleNotFound());
  expect(screen.getByRole("searchbox", { name: "Search movies and shows" })).toHaveValue("wall·e");
});

it.each([
  ["a wrong address", NotFound, "This page isn't here"],
  ["a missing disc", TitleNotFound, "We don't have that disc"],
])("offers search and links for %s", async (_, Page, heading) => {
  render(await Page());
  expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(heading);
  const box = screen.getByRole("searchbox", { name: "Search movies and shows" });
  expect(box).toHaveAttribute("name", "s");
  expect(box.closest("form")).toHaveAttribute("action", "/product-type/movies");
  // The header has a search too, so this one needs its own name.
  expect(screen.getByRole("search", { name: "Movies and shows" })).toContainElement(box);
  expect(screen.getByRole("link", { name: "Movies" })).toHaveAttribute("href", "/product-type/movies");
});

it("lets people try again and never shows the error text", () => {
  const retry = vi.fn();
  render(<ErrorPage error={Object.assign(new Error("password=secret at db.ts"), { digest: "123456" })} retry={retry} />);
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  expect(retry).toHaveBeenCalledOnce();
  expect(document.body).toHaveTextContent("Mention this number: 123456");
  expect(document.body).not.toHaveTextContent("secret");
});

it("has no loading screen above a title page: it would answer 200 for a missing disc", () => {
  for (const place of ["src/app", "src/app/product", "src/app/product/[slug]"]) expect(existsSync(`${place}/loading.tsx`), place).toBe(false);
});
