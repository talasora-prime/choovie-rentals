import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { Title } from "../lib/catalog";
import { HomeFaq } from "../components/home/HomeFaq";
import { HomePage } from "../components/home/HomePage";
import { FEATURED_SHOWS, HERO_IMAGE } from "../components/marketing/figma-assets";

const movie: Title = { slug: "project-hail-mary", name: "Project Hail Mary", kind: "movie", year: 2026, synopsis: "A science teacher wakes aboard a spaceship.", rating: "PG-13", runtime: "2h 36m", genres: ["Science Fiction"], formats: ["4K UHD"], poster: ["#111", "#222"] };

describe("homepage", () => {
  it("shows searched movies and the required homepage links", () => {
    render(<HomePage movies={[movie]} />);
    expect(screen.getByRole("link", { name: /see all movies/i })).toHaveAttribute("href", "/product-type/movies");
    expect(screen.getByRole("link", { name: /subscribe/i })).toHaveAttribute("href", "/subscribe");
    expect(screen.getByRole("link", { name: /see all faq/i })).toHaveAttribute("href", "/faq");
    expect(screen.getByRole("link", { name: /project hail mary poster/i })).toHaveAttribute("href", "/product/project-hail-mary");
    expect(document.querySelector("img")?.getAttribute("src")).toBe(HERO_IMAGE);
  });

  it("opens each homepage FAQ with the published answer", () => {
    render(<HomeFaq />);
    expect(screen.getByText(/complete authority over your account/i)).toBeVisible();
    const penny = screen.getByRole("button", { name: /\$0\.01/ });
    fireEvent.click(penny);
    expect(penny).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText(/placeholder for processing/i)).toBeVisible();
    expect(screen.queryByText(/complete authority over your account/i)).not.toBeInTheDocument();
    const packaging = screen.getByRole("button", { name: /discs be packaged/i });
    fireEvent.click(packaging);
    expect(screen.getByText(/6x6x2 cardboard box/i)).toBeVisible();
    expect(screen.queryByText(/placeholder for processing/i)).not.toBeInTheDocument();
  });
});
