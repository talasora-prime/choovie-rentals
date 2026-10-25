import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Artwork } from "../components/marketing/Artwork";
import {
  CHOOVIE_LOGO,
  FEATURED_MOVIES,
  FEATURED_SHOWS,
  HERO_IMAGE,
  posterForTitle,
} from "../components/marketing/figma-assets";

describe("Artwork", () => {
  it("exposes an accessible missing-poster state when no image is available", () => {
    const { container } = render(<Artwork title="Night Harbor" alt="Night Harbor poster" />);
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
    expect(screen.getByRole("status", { name: /poster unavailable/i })).toBeInTheDocument();
    expect(screen.getByText("Poster unavailable")).toBeInTheDocument();
    expect(screen.getByText("Night Harbor")).toBeInTheDocument();
    const status = container.querySelector("[data-artwork-state]");
    expect(status).toHaveAttribute("data-artwork-state", "missing");
    expect(status).toHaveAccessibleName(/poster unavailable/i);
    expect(status?.textContent).toMatch(/Night Harbor/);
  });

  it("falls back to the missing-poster state after an image error", () => {
    render(<Artwork src="/posters/broken.jpg" title="Broken Reel" alt="Broken Reel poster" />);
    fireEvent.error(screen.getByRole("img", { name: "Broken Reel poster" }));
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
    expect(screen.getByRole("status", { name: /poster unavailable: broken reel/i })).toBeInTheDocument();
    expect(screen.getByText("Poster unavailable")).toBeInTheDocument();
    expect(screen.getByText("Broken Reel")).toBeInTheDocument();
  });

  it("recovers when src is replaced after an error", () => {
    const { rerender } = render(
      <Artwork src="/posters/broken.jpg" title="Broken Reel" alt="Broken Reel poster" />,
    );
    fireEvent.error(screen.getByRole("img", { name: "Broken Reel poster" }));
    expect(screen.queryByRole("img")).not.toBeInTheDocument();

    rerender(<Artwork src="/posters/fixed.jpg" title="Broken Reel" alt="Fixed reel poster" />);
    const img = screen.getByRole("img", { name: "Fixed reel poster" });
    expect(img).toHaveAttribute("src", "/posters/fixed.jpg");
    expect(screen.queryByText("Poster unavailable")).not.toBeInTheDocument();
  });

});

describe("figma poster mapping", () => {
  it("returns the local crop only for an exact title", () => {
    expect(posterForTitle("Project Hail Mary")).toBe("/figma/posters/project-hail-mary.webp");
    expect(posterForTitle("  project hail mary ")).toBe("/figma/posters/project-hail-mary.webp");
    expect(posterForTitle("Now You See Me: Now You Don't")).toBe(
      "/figma/posters/now-you-see-me-now-you-dont.webp",
    );
    expect(posterForTitle("Mission: Impossible – The Final Reckoning")).toBe(
      "/figma/posters/mission-impossible-final-reckoning.webp",
    );
    expect(posterForTitle("Fallout")).toBe("/figma/shows/fallout.webp");
    expect(posterForTitle("Made")).toBe("/figma/posters/made.webp");
  });

  it("refuses a partial, empty, or unrelated title", () => {
    expect(posterForTitle("Hail")).toBeUndefined();
    expect(posterForTitle("Project Hail Mary 2")).toBeUndefined();
    expect(posterForTitle("Night Harbor")).toBe("/catalog/posters/night-harbor.webp");
    expect(posterForTitle("")).toBeUndefined();
    expect(posterForTitle("Fall")).toBeUndefined();
  });

  it("accepts a verified year and rejects a different film that only shares the name", () => {
    expect(posterForTitle("Made", 2001)).toBe("/figma/posters/made.webp");
    expect(posterForTitle("  made ", 2001)).toBe("/figma/posters/made.webp");
    expect(posterForTitle("Made")).toBe("/figma/posters/made.webp");
    expect(posterForTitle("Made", 2026)).toBe("/catalog/posters/made-2026.webp");
    expect(posterForTitle("Unknown Reel", 2001)).toBeUndefined();
    expect(posterForTitle("Project Hail Mary", 2026)).toBe(
      "/figma/posters/project-hail-mary.webp",
    );
  });

  it("keeps every featured title on its own file", () => {
    const sources = [...FEATURED_MOVIES, ...FEATURED_SHOWS].map((item) => item.src);
    expect(new Set(sources).size).toBe(sources.length);
    expect(sources.every((src) => src.startsWith("/figma/"))).toBe(true);
    expect(sources.some((src) => src.includes("figma.com"))).toBe(false);
    expect(HERO_IMAGE.startsWith("/figma/")).toBe(true);
    expect(CHOOVIE_LOGO.startsWith("/figma/")).toBe(true);
  });
});
