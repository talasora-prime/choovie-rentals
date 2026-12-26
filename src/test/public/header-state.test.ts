import { beforeEach, expect, it, vi } from "vitest";

const jar = vi.hoisted(() => ({ names: [] as string[] }));
const db = vi.hoisted(() => vi.fn());
const getSessionMember = vi.hoisted(() => vi.fn());
vi.mock("next/headers", () => ({ cookies: async () => ({ getAll: () => jar.names.map((name) => ({ name, value: "x" })) }) }));
vi.mock("@/db", () => ({ db }));
vi.mock("@/lib/account/member", () => ({ getSessionMember }));
vi.mock("@/lib/cart/service", () => ({ getHeaderCartCount: async () => 2 }));
import { readHeaderState } from "@/components/site/header-state";

const VISITOR = { signedIn: false, staff: false, name: "", queue: 0, cart: 0 };
beforeEach(() => {
  vi.clearAllMocks();
  jar.names = [];
  db.mockReturnValue({ select: () => ({ from: () => ({ where: async () => [{ n: 7 }] }) }) });
});

it("asks nothing for a visitor without a session cookie", async () => {
  jar.names = ["theme", "authjs.csrf-token"];
  expect(await readHeaderState()).toEqual(VISITOR);
  expect(getSessionMember).not.toHaveBeenCalled();
  expect(db).not.toHaveBeenCalled();
});

it("shows a member their name, queue and cart", async () => {
  jar.names = ["__Secure-authjs.session-token"];
  getSessionMember.mockResolvedValue({ id: "1", name: " ", username: "mara", staff: false });
  expect(await readHeaderState()).toEqual({ signedIn: true, staff: false, name: "mara", queue: 7, cart: 2 });
});

it("treats an old session as a visitor, and a broken database does not take the page down", async () => {
  jar.names = ["authjs.session-token"];
  getSessionMember.mockResolvedValue(null);
  expect(await readHeaderState()).toEqual(VISITOR);
  expect(db).not.toHaveBeenCalled();
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  getSessionMember.mockRejectedValue(new Error("no database"));
  expect(await readHeaderState()).toEqual(VISITOR);
  expect(log).toHaveBeenCalledOnce();
});
