import { expect, it } from "vitest";
import { sharpEnough } from "@/components/ui/Poster";

it("asks for two thirds of the width on a 3x screen, and only there", () => {
  expect(sharpEnough("(max-width: 899px) 24vw, 180px")).toBe("(max-width: 899px) and (min-resolution: 2.5dppx) calc(24vw * 0.67), (min-resolution: 2.5dppx) calc(180px * 0.67), (max-width: 899px) 24vw, 180px");
  expect(sharpEnough("60px")).toBe("(min-resolution: 2.5dppx) calc(60px * 0.67), 60px");
});
