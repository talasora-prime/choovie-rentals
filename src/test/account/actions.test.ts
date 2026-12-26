import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ redirect: vi.fn((url: string) => { throw Object.assign(new Error(url), { digest: `NEXT_REDIRECT;replace;${url};307;` }); }) }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/headers", () => ({ headers: vi.fn(async () => new Headers()) }));
vi.mock("next/server", () => ({ after: vi.fn() }));
vi.mock("@/lib/auth/logout", () => ({ logOut: vi.fn(), logOutEverywhere: vi.fn() }));
vi.mock("@/lib/account/member", () => ({ getSessionMember: vi.fn() }));
vi.mock("@/lib/account/addresses", async (original) => ({ ...(await original<object>()), listAddresses: vi.fn(), saveAddress: vi.fn() }));
vi.mock("@/lib/account/box-requests", () => ({ askForSingleOrder: vi.fn(), reportDamagedDisc: vi.fn() }));
vi.mock("@/lib/account/details", () => ({ changeEmail: vi.fn(), changePassword: vi.fn(), saveName: vi.fn() }));
vi.mock("@/lib/account/subscription", () => ({ cancelPlan: vi.fn(), keepPlan: vi.fn(), pausePlan: vi.fn(), payUnpaidMonth: vi.fn(), resumePlan: vi.fn() }));
vi.mock("@/lib/auth/login", () => ({ logIn: vi.fn() }));
vi.mock("@/lib/auth/reset", () => ({ completePasswordReset: vi.fn(), requestPasswordReset: vi.fn(), RESET_REQUEST_MESSAGE: "If that account exists, we sent a link." }));
vi.mock("@/lib/auth/users", () => ({ registerMember: vi.fn() }));
vi.mock("@/lib/payments/cards", () => ({ makeDefaultCard: vi.fn(), removeCard: vi.fn() }));

import { revalidatePath } from "next/cache";
import * as actions from "@/app/my-account/actions";
import { idle } from "@/components/account/form-state";
import { listAddresses, saveAddress } from "@/lib/account/addresses";
import { askForSingleOrder, reportDamagedDisc } from "@/lib/account/box-requests";
import { changeEmail, changePassword, saveName } from "@/lib/account/details";
import { getSessionMember } from "@/lib/account/member";
import { cancelPlan, keepPlan, pausePlan, payUnpaidMonth, resumePlan } from "@/lib/account/subscription";
import { logIn } from "@/lib/auth/login";
import { logOut, logOutEverywhere } from "@/lib/auth/logout";
import { requestPasswordReset } from "@/lib/auth/reset";
import { registerMember } from "@/lib/auth/users";
import { makeDefaultCard, removeCard } from "@/lib/payments/cards";

const home = { kind: "shipping", fullName: "Ada Lindqvist", line1: "2240 N Farwell Ave", line2: "", city: "Milwaukee", region: "WI", postalCode: "53202", country: "US", phone: "" };
// Every form also carries a stranger's id, the way somebody could add one in the browser.
const form = (values: Record<string, string> = {}) => {
  const data = new FormData();
  for (const [name, value] of Object.entries({ memberId: "stranger", userId: "stranger", ...values })) data.set(name, value);
  return data;
};
const ok = { ok: true } as never;

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(getSessionMember).mockResolvedValue({ id: "member-1" } as never);
});

const CHANGES = [
  ["report a damaged disc", () => actions.reportDamageAction(idle, form({ lineId: "line-1", note: "Scratch" })), reportDamagedDisc],
  ["ship a single order", () => actions.shipSingleAction(idle, form({ boxId: "box-1" })), askForSingleOrder],
  ["pause", () => actions.pausePlanAction(), pausePlan],
  ["resume", () => actions.resumePlanAction(idle, form({ cents: "4999" })), resumePlan],
  ["cancel", () => actions.cancelPlanAction(), cancelPlan],
  ["keep", () => actions.keepPlanAction(), keepPlan],
  ["pay the month", () => actions.payMonthAction(), payUnpaidMonth],
  ["default card", () => actions.defaultCardAction(idle, form({ id: "card-1" })), makeDefaultCard],
  ["remove a card", () => actions.removeCardAction(idle, form({ id: "card-1" })), removeCard],
  ["name", () => actions.saveNameAction(idle, form({ displayName: "Ada" })), saveName],
  ["email", () => actions.changeEmailAction(idle, form({ email: "a@example.com", currentPassword: "x" })), changeEmail],
  ["password", () => actions.changePasswordAction(idle, form({ currentPassword: "x", newPassword: "a longer one" })), changePassword],
  ["log out on all devices", () => actions.logoutEverywhereAction(), logOutEverywhere],
  ["address", () => actions.saveAddressAction(idle, form(home)), saveAddress],
] as const;

describe.each(CHANGES)("%s", (_name, run, work) => {
  it("is done for the member of the session, whoever the form names", async () => {
    vi.mocked(work as () => unknown).mockResolvedValue({ ok: true, message: "Done." });
    await run().catch(() => {});
    expect(work).toHaveBeenCalledOnce();
    expect(vi.mocked(work as (...args: unknown[]) => unknown).mock.calls[0]![0]).toBe("member-1");
    expect(JSON.stringify(vi.mocked(work as () => unknown).mock.calls)).not.toContain("stranger");
    expect(revalidatePath).toHaveBeenCalledWith("/my-account", "layout");
  });

  it("does nothing without a session", async () => {
    vi.mocked(getSessionMember).mockResolvedValue(null);
    expect(await run()).toMatchObject({ status: "error", message: expect.stringContaining("logged out") });
    expect(work).not.toHaveBeenCalled();
  });
});

describe("logging in", () => {
  const login = (next: string) => actions.loginAction(idle, form({ identifier: " ada@example.com ", password: "secret 123", next }));
  it("goes back only to pages of our own site", async () => {
    vi.mocked(logIn).mockResolvedValue({ ok: true, staff: false });
    await expect(login("/movie-que?slot=2")).rejects.toThrow("/movie-que?slot=2");
    for (const away of ["https://evil.example", "//evil.example", "/\\evil.example", "/\t/evil.example", "javascript:alert(1)", "/api/auth/signout", ""]) await expect(login(away), away).rejects.toThrow(/^\/my-account$/);
  });
  it("takes staff to the staff area, unless they were on their way to a page", async () => {
    vi.mocked(logIn).mockResolvedValue({ ok: true, staff: true });
    await expect(login("")).rejects.toThrow(/^\/staff$/);
    await expect(login("/cart")).rejects.toThrow(/^\/cart$/);
  });
  it("stays only when asked to", async () => {
    vi.mocked(logIn).mockResolvedValue({ ok: true, staff: false });
    await login("").catch(() => {});
    await actions.loginAction(idle, form({ identifier: "ada", password: "x", remember: "1" })).catch(() => {});
    expect(vi.mocked(logIn).mock.calls.map(([input]) => input.remember)).toEqual([false, true]);
    expect(vi.mocked(logIn).mock.calls[0]![0].identifier).toBe("ada@example.com");
  });
  it("names both empty fields and asks nobody", async () => {
    expect((await actions.loginAction(idle, form())).fields).toHaveProperty("identifier");
    expect((await actions.loginAction(idle, form())).fields).toHaveProperty("password");
    expect(logIn).not.toHaveBeenCalled();
  });
  it("a new account goes on to where the visitor was, never elsewhere", async () => {
    vi.mocked(registerMember).mockResolvedValue(ok);
    vi.mocked(logIn).mockResolvedValue({ ok: true, staff: false });
    const register = (next: string) => actions.registerAction(idle, form({ email: "ada@example.com", password: "secret 123", displayName: "Ada", next }));
    await expect(register("/subscribe/start?plan=masterpiece")).rejects.toThrow("/subscribe/start?plan=masterpiece");
    await expect(register("https://evil.example")).rejects.toThrow(/^\/my-account$/);
  });
  it("answers a lost password the same way for every name", async () => {
    vi.mocked(requestPasswordReset).mockResolvedValue(undefined as never);
    const known = await actions.lostPasswordAction(idle, form({ identifier: "ada@example.com" }));
    expect(await actions.lostPasswordAction(idle, form({ identifier: "nobody" }))).toEqual(known);
  });
});

describe("addresses and details", () => {
  it("leave the editor only when the address is stored", async () => {
    vi.mocked(saveAddress).mockResolvedValue(undefined as never);
    await expect(actions.saveAddressAction(idle, form(home))).rejects.toThrow("/my-account/addresses?saved=1");
    vi.mocked(saveAddress).mockRejectedValueOnce(new Error("database away"));
    await expect(actions.saveAddressAction(idle, form(home))).rejects.toThrow("database away");
  });
  it("name every field that is wrong", async () => {
    const state = await actions.saveAddressAction(idle, form({ ...home, line1: "", postalCode: "1" }));
    expect(Object.keys(state.fields!).sort()).toEqual(["line1", "postalCode"]);
    expect(saveAddress).not.toHaveBeenCalled();
  });
  it("copy the member's own address to the other kind", async () => {
    vi.mocked(listAddresses).mockResolvedValue([{ ...home, id: "a" }] as never);
    vi.mocked(saveAddress).mockResolvedValue(undefined as never);
    expect((await actions.copyAddressAction(idle, form({ kind: "billing" }))).status).toBe("done");
    expect(saveAddress).toHaveBeenCalledWith("member-1", expect.objectContaining({ kind: "billing", line1: home.line1 }));
  });
  it("put a refused email or password next to its field", async () => {
    vi.mocked(changeEmail).mockResolvedValue({ ok: false, field: "currentPassword", error: "That is not your password." } as never);
    expect((await actions.changeEmailAction(idle, form({ email: "a@example.com", currentPassword: "x" }))).fields).toEqual({ currentPassword: "That is not your password." });
    expect((await actions.changePasswordAction(idle, form({ newPassword: "a longer one" }))).fields).toHaveProperty("currentPassword");
    expect(changePassword).not.toHaveBeenCalled();
  });
});

describe("logging out", () => {
  it("goes to the log-in page, here and on all devices", async () => {
    await expect(actions.logoutAction()).rejects.toThrow(/^\/my-account$/);
    expect(logOut).toHaveBeenCalledOnce();
    expect(logOutEverywhere).not.toHaveBeenCalled();
    await expect(actions.logoutEverywhereAction()).rejects.toThrow(/^\/my-account$/);
  });
  it("never looks done when the login could not be ended", async () => {
    vi.mocked(logOut).mockRejectedValueOnce(new Error("database away"));
    await expect(actions.logoutAction()).rejects.toThrow("database away");
  });
});

it("a new password loads the page again, because this session has a new cookie", async () => {
  vi.mocked(changePassword).mockResolvedValue(ok);
  await expect(actions.changePasswordAction(idle, form({ currentPassword: "x", newPassword: "a longer one" }))).rejects.toThrow("/my-account/account-details");
});
