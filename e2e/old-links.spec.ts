import { expect, test } from "./helpers";

test("a title link of the old shop opens the title after one redirect", async ({ request, page }) => {
  const answer = await request.get("/product/one-battler-after-another/?add-to-cart=12", { maxRedirects: 0 });
  expect([answer.status(), new URL(answer.headers().location!, "http://x").pathname]).toEqual([308, "/product/one-battle-after-another"]);
  await page.goto("/product/fallout-season-two-disc-1/");
  await expect(page).toHaveURL(/\/product\/fallout-s2-d1$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Fallout");
});

test.describe("a title we don't have", () => {
  test.use({ allowErrors: [/404/] });
  test("fills in the search, which works", async ({ page }) => {
    expect((await page.goto("/product/the-godfather-season-9-disc-4-blu-ray/"))?.status()).toBe(404);
    const form = page.getByRole("main").getByRole("search");
    await expect(form.getByRole("searchbox")).toHaveValue("the godfather");
    await form.getByRole("button", { name: "Search" }).click();
    await expect(page).toHaveURL(/\?s=the\+godfather$/);
    await expect(page.getByRole("main").getByRole("link", { name: /The Godfather/ }).first()).toBeVisible();
  });
});
