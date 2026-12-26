import { test } from "@playwright/test";
import { makeTemplate } from "./site";

test("make the shop that the journey tests copy", async () => {
  test.setTimeout(120_000);
  await makeTemplate();
});
