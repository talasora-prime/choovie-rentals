import { readFileSync } from "node:fs";
import { render } from "@testing-library/react";
import { expect, it } from "vitest";
import { OurStory } from "@/components/home/OurStory";

const STORY = `Our story.
MILWAUKEE, WI
2025

Choovie was about to close its doors.
I couldn’t let that happen, so in 2025 I bought it.

Today we’re a small shop in Milwaukee. Every disc is checked, packed and shipped by hand, and every email is answered by me. I’m not trying to be the biggest rental service, just the one that treats physical media and the people who love it with care.

Thanks for being part of the Choovie crew.

Steve, Owner`;

it("tells the owner's story word for word, line by line", () => {
  const { container } = render(<OurStory />);
  container.querySelectorAll("br").forEach((line) => line.replaceWith("\n"));
  const lines = [...container.querySelectorAll("h2, p")].flatMap((part) => part.textContent!.split("\n"));
  expect(lines).toEqual(STORY.split("\n").filter(Boolean));
  expect(readFileSync("docs/COPY.md", "utf8")).toContain(STORY);
});
