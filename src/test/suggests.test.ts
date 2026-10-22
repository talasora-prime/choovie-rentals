import { beforeEach, describe, expect, it, vi } from "vitest";

const findTitles = vi.hoisted(() => vi.fn());

vi.mock("../lib/search", () => ({
  findTitles,
}));

import { suggest } from "../lib/suggests";

beforeEach(() => {
  findTitles.mockReset();
});

describe("suggest", () => {
  it("maps catalog titles into header suggestions", async () => {
    findTitles.mockResolvedValue({
      items: [
        {
          slug: "made",
          name: "Made",
          kind: "movie",
          year: 2026,
          synopsis: "",
          rating: "PG-13",
          runtime: "1h 52m",
          genres: ["Drama"],
          formats: ["DVD"],
          poster: ["#111111", "#222222"],
        },
      ],
      total: 4,
    });
    const result = await suggest("ma", 5);
    expect(findTitles).toHaveBeenCalledWith("ma", undefined, 5);
    expect(result.total).toBe(4);
    expect(result.items[0]).toEqual({
      slug: "made",
      name: "Made",
      url: "/product/made",
      poster: ["#6b3fa0", "#1b0f3a"],
    });
  });
});
