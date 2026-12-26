import { cleanup, render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { QueueCount } from "@/components/queue/QueueCount";

let store = { ready: false, ids: [] as string[] };
vi.mock("@/components/queue/QueueProvider", () => ({ useQueue: () => store }));
afterEach(cleanup);

const words = (count: number) => render(<QueueCount count={count} />).container.textContent;

it("shows the server's number first, then follows the queue", () => {
  store = { ready: false, ids: [] };
  expect(words(4)).toBe("4 discs");
  store = { ready: true, ids: ["a"] };
  expect(words(4)).toBe("1 disc");
  store = { ready: true, ids: [] };
  expect(words(4)).toBe("");
});
