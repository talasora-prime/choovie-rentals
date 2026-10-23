import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  redirect: vi.fn((url: string) => {
    const error = new Error(`NEXT_REDIRECT:${url}`);
    (error as Error & { digest: string }).digest = `NEXT_REDIRECT;replace;${url};307;`;
    throw error;
  }),
}));

vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}));

vi.mock("next/headers", () => ({
  cookies: vi.fn(),
}));

vi.mock("next-auth", () => ({
  AuthError: class AuthError extends Error {},
}));

vi.mock("@/auth", () => ({
  auth: vi.fn(),
  signIn: vi.fn(),
  signOut: vi.fn(),
}));

vi.mock("@/lib/account/member", () => ({
  getSessionMember: vi.fn(),
}));

vi.mock("@/lib/account/details", () => ({
  updateAccountDetails: vi.fn(),
}));

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { saveDetailsAction } from "../../app/my-account/actions";
import { updateAccountDetails } from "@/lib/account/details";
import { getSessionMember } from "@/lib/account/member";

const member = {
  id: "member-1",
  email: "ada@example.com",
  name: "Ada",
  username: "ada",
  selectedPlanSlug: null,
};

function detailsData(overrides: Record<string, string> = {}) {
  const data = new FormData();
  data.set("displayName", "Ada");
  data.set("username", "ada2");
  data.set("email", "ada@example.com");
  data.set("currentPassword", "");
  data.set("newPassword", "");
  data.set("confirmPassword", "");
  for (const [name, value] of Object.entries(overrides)) data.set(name, value);
  return data;
}

describe("saveDetailsAction", () => {
  beforeEach(() => {
    vi.mocked(getSessionMember).mockReset();
    vi.mocked(updateAccountDetails).mockReset();
    vi.mocked(redirect).mockClear();
    vi.mocked(revalidatePath).mockClear();
    vi.mocked(getSessionMember).mockResolvedValue(member);
  });

  it("redirects to the refreshed details page only after the account is stored", async () => {
    const order: string[] = [];
    vi.mocked(updateAccountDetails).mockImplementation(async () => {
      order.push("save");
      return { ok: true, message: "Account details saved." };
    });
    vi.mocked(redirect).mockImplementation((url: string) => {
      order.push(`redirect:${url}`);
      const error = new Error("NEXT_REDIRECT");
      (error as Error & { digest: string }).digest = `NEXT_REDIRECT;replace;${url};307;`;
      throw error;
    });

    await expect(saveDetailsAction({ status: "idle", message: "" }, detailsData())).rejects.toThrow("NEXT_REDIRECT");
    expect(order).toEqual(["save", "redirect:/my-account/account-details?saved=1"]);
    expect(updateAccountDetails).toHaveBeenCalledWith("member-1", expect.objectContaining({ username: "ada2", currentPassword: "" }));
    expect(revalidatePath).toHaveBeenCalledWith("/my-account/account-details");
    expect(revalidatePath).toHaveBeenCalledWith("/my-account");
  });

  it("stays in the editor when validation or the save fails", async () => {
    const invalid = await saveDetailsAction({ status: "idle", message: "" }, detailsData({ username: "a" }));
    expect(invalid.status).toBe("error");
    expect(invalid.fields?.username).toMatch(/3 to 32/);
    expect(updateAccountDetails).not.toHaveBeenCalled();
    expect(redirect).not.toHaveBeenCalled();
    expect(revalidatePath).not.toHaveBeenCalled();

    vi.mocked(updateAccountDetails).mockResolvedValue({ ok: false, error: "The current password does not match.", field: "currentPassword" });
    const rejected = await saveDetailsAction({ status: "idle", message: "" }, detailsData({ email: "ada2@example.com", currentPassword: "wrong-pass" }));
    expect(rejected).toEqual({ status: "error", message: "", fields: { currentPassword: "The current password does not match." } });
    expect(redirect).not.toHaveBeenCalled();
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("does not save or redirect without a session", async () => {
    vi.mocked(getSessionMember).mockResolvedValue(null);
    const result = await saveDetailsAction({ status: "idle", message: "" }, detailsData());
    expect(result).toEqual({ status: "error", message: "Sign in to continue." });
    expect(updateAccountDetails).not.toHaveBeenCalled();
    expect(redirect).not.toHaveBeenCalled();
  });
});
