import { beforeEach, expect, it, vi } from "vitest";

vi.mock("@/auth", () => ({ signOut: vi.fn() }));
vi.mock("@/db", () => ({ db: vi.fn() }));
vi.mock("@/lib/account/member", () => ({ readSession: vi.fn() }));
vi.mock("@/lib/auth/ended-logins", () => ({ endLogin: vi.fn() }));

import { signOut } from "@/auth";
import { readSession } from "@/lib/account/member";
import { endLogin } from "@/lib/auth/ended-logins";
import { logOut } from "@/lib/auth/logout";

beforeEach(() => vi.clearAllMocks());

it("ends the login of this cookie, then takes the cookie away", async () => {
  vi.mocked(readSession).mockResolvedValue({ user: { loginId: "login-1", loginEnds: 1_800_000_000 } } as never);
  await logOut();
  expect(endLogin).toHaveBeenCalledWith("login-1", 1_800_000_000);
  expect(signOut).toHaveBeenCalledWith({ redirect: false });
});

it("keeps the cookie when the login could not be ended", async () => {
  vi.mocked(readSession).mockResolvedValue({ user: { loginId: "login-1", loginEnds: 1 } } as never);
  vi.mocked(endLogin).mockRejectedValueOnce(new Error("database away"));
  await expect(logOut()).rejects.toThrow("database away");
  expect(signOut).not.toHaveBeenCalled();
});

it("takes away an old or expired cookie that has nothing to end", async () => {
  for (const session of [null, { user: { loginId: "" } }]) {
    vi.mocked(readSession).mockResolvedValue(session as never);
    await logOut();
  }
  expect(endLogin).not.toHaveBeenCalled();
  expect(signOut).toHaveBeenCalledTimes(2);
});
