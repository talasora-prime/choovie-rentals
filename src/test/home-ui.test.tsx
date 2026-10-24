import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { HomeFaq } from "../components/home/HomeFaq";
import { HomePage } from "../components/home/HomePage";
import { FEATURED_MOVIES, FEATURED_SHOWS, HERO_IMAGE } from "../components/marketing/figma-assets";

describe("homepage", () => {
  it("shows the Figma featured movies with their matching posters", () => {
    render(<HomePage />);
    expect(screen.getByRole("link", { name: /see all movies/i })).toHaveAttribute("href", "/product-type/movies");
    for (const movie of FEATURED_MOVIES) {
      const card = screen.getByRole("link", { name: new RegExp(movie.title, "i") });
      expect(card).toHaveAttribute("href", `/product-type/movies?s=${encodeURIComponent(movie.title)}`);
      expect(card.querySelector("img")).toHaveAttribute("src", movie.src);
      expect(card.querySelector("img")).toHaveAttribute("alt", `${movie.title} poster`);
    }
    const fallout = screen.getByRole("link", { name: /Fallout/ });
    expect(fallout).toHaveAttribute("href", "/product-type/tv-shows?s=Fallout");
    expect(fallout.querySelector("img")).toHaveAttribute("src", FEATURED_SHOWS[0]?.src);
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
