import { render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import robots from "@/app/robots";
import sitemap from "@/app/sitemap";
import { JsonLd } from "@/components/JsonLd";
import type { TitleDetail } from "@/lib/catalog/types";
import { faqJsonLd, pageMeta, rootMetadata, siteUrl, titleJsonLd, titleMeta } from "@/lib/seo";

const listed = [{ slug: "interstellar", updatedAt: new Date("2026-12-20T00:00:00Z") }];
vi.mock("@/db", () => ({ db: () => ({ select: () => ({ from: () => ({ where: () => ({ orderBy: async () => listed }) }) }) }) }));

afterEach(() => vi.unstubAllEnvs());

const film: TitleDetail = {
  id: "1", slug: "interstellar", name: "Interstellar", kind: "movie", year: 2014, rating: "PG-13", runtimeMinutes: 169,
  posterKey: "interstellar-0a1b2c3d", posterColor: "#123", comingSoon: false, releaseDate: null, discLabel: null,
  discs: [
    { discId: "a", format: "4K UHD", features: [], available: 1 },
    { discId: "b", format: "Blu-Ray", features: [], available: 0 },
  ],
  synopsis: "A crew leaves a dying Earth through a wormhole to find people a new home, and a pilot has to choose between seeing his children again and saving everyone else on the planet.",
  tagline: null, genres: ["Drama"], director: "Christopher Nolan", cast: ["Anne Hathaway"], label: null, trailerUrl: null, reviewsUrl: null,
  backdropKey: null, episodes: null, siblings: [],
};

describe("the preview switch", () => {
  it.each([undefined, "", "0", "true", "yes"])("keeps search engines out when SITE_INDEXABLE is %s", async (value) => {
    vi.stubEnv("SITE_INDEXABLE", value);
    expect(robots()).toEqual({ rules: { userAgent: "*", disallow: "/" } });
    expect(rootMetadata().robots).toEqual({ index: false, follow: false });
    expect(await sitemap()).toEqual([]);
  });

  it("opens the public pages, and only those, with SITE_INDEXABLE=1", async () => {
    vi.stubEnv("SITE_INDEXABLE", "1");
    vi.stubEnv("APP_URL", "https://choovie.example/");
    const rules = robots();
    expect(rules.sitemap).toBe("https://choovie.example/sitemap.xml");
    expect(rules.rules).toMatchObject({ allow: "/", disallow: expect.arrayContaining(["/api/", "/cart", "/checkout", "/my-account", "/movie-que", "/staff"]) });
    expect(rootMetadata().robots).toEqual({ index: true, follow: true });
    const urls = (await sitemap()).map((entry) => entry.url);
    expect(urls).toContain("https://choovie.example/faq");
    expect(urls).toContain("https://choovie.example/product/interstellar");
    expect(urls.some((url) => /cart|checkout|my-account|staff|movie-que/.test(url))).toBe(false);
  });

  it("never lets a page turn indexing on, and keeps personal pages out for good", () => {
    vi.stubEnv("SITE_INDEXABLE", "1");
    expect(pageMeta({ title: "FAQ", path: "/faq" })).not.toHaveProperty("robots");
    expect(titleMeta(film)).not.toHaveProperty("robots");
    expect(pageMeta({ title: "Cart", path: "/cart", personal: true }).robots).toEqual({ index: false, follow: false });
  });
});

describe("page metadata", () => {
  it("takes the address from APP_URL and refuses anything that is not a web address", () => {
    vi.stubEnv("APP_URL", "https://choovie.example/some/path");
    expect(siteUrl()).toBe("https://choovie.example");
    vi.stubEnv("APP_URL", "javascript:alert(1)");
    expect(siteUrl()).toBe("http://localhost:3000");
  });

  it("gives every page a canonical path and a share picture", () => {
    const meta = pageMeta({ title: "FAQ", description: "Answers.", path: "/faq" });
    expect(meta.alternates?.canonical).toBe("/faq");
    expect(meta.openGraph).toMatchObject({ title: "FAQ", description: "Answers.", url: "/faq", images: [{ url: "/opengraph-image.jpg" }] });
  });

  it("shares a title with its poster, formats and a short description", () => {
    const meta = titleMeta(film);
    expect(meta.title).toBe("Interstellar (2014) on 4K UHD and Blu-ray");
    expect(meta.description!.length).toBeLessThanOrEqual(156);
    expect(meta.description).toMatch(/\w…$/);
    expect(meta.openGraph).toMatchObject({ url: "/product/interstellar", images: [{ url: "/media/p/interstellar-0a1b2c3d-780.webp" }] });
    expect(titleMeta({ ...film, kind: "show", name: "Fallout", discLabel: "Season 2, disc 1" }).title).toBe("Fallout, Season 2, disc 1 on 4K UHD and Blu-ray");
  });
});

describe("structured data", () => {
  it("states only facts we have", () => {
    const data = titleJsonLd(film);
    expect(data).toMatchObject({ "@type": "Movie", name: "Interstellar", datePublished: "2014", duration: "PT169M", director: [{ name: "Christopher Nolan" }] });
    for (const invented of ["aggregateRating", "review", "offers"]) expect(data).not.toHaveProperty(invented);
    expect(titleJsonLd({ ...film, year: null, director: null, cast: [], genres: [], rating: null, runtimeMinutes: null, synopsis: null })).not.toHaveProperty("director");
  });

  it("cannot be used to close the script tag", () => {
    const { container } = render(<JsonLd data={faqJsonLd([{ question: "</script><script>alert(1)</script>", answer: "No." }])} />);
    expect(container.innerHTML.match(/<\/script>/g)).toHaveLength(1);
    expect(JSON.parse(container.querySelector("script")!.textContent!).mainEntity[0].name).toContain("</script>");
  });
});
