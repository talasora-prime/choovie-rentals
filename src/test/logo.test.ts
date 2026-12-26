import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { expect, test } from "vitest";

// Owner's rule: the Choovie logo stays exactly as it is on choovierentals.com. Do not update these hashes to make a change pass.
const files = {
  "public/choovie-logo.svg": "4fed387f8f273b63f8958be653fdb455819bd4547ecf82f364daf4ddf3e000e3",
  "src/app/icon.svg": "4a2b8ae8f9f183b791fca012ad9e21d8b8b2d2dbc4662feebc3e22457e0b42d0", "src/app/apple-icon.png": "6b3e04eb53e4db737e65b6b34b98484639633975217f7fd1f270a5064eb19db1", "src/app/favicon.ico": "484c3c8faa4a64faf93a04716474e8db1898a9d5dca6799fc6d4dd3d94c9554b",
};

test.each(Object.entries(files))("%s is unchanged", (file, hash) => {
  expect(createHash("sha256").update(readFileSync(file)).digest("hex")).toBe(hash);
});
