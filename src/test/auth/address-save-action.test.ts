import { beforeEach, describe, expect, it, vi } from "vitest";
import { idleForm } from "@/lib/account/form-state";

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

vi.mock("@/lib/account/addresses", async () => {
  const actual = await vi.importActual<typeof import("@/lib/account/addresses")>("@/lib/account/addresses");
  return { ...actual, saveAddress: vi.fn() };
});

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { saveAddressAction } from "../../app/my-account/actions";
import { saveAddress } from "@/lib/account/addresses";
import { getSessionMember } from "@/lib/account/member";

const member = {
  id: "member-1",
  email: "ada@example.com",
  name: "Ada",
  username: "ada",
  selectedPlanSlug: null,
};

function addressData(kind: "billing" | "shipping") {
  const data = new FormData();
  data.set("kind", kind);
  data.set("firstName", "Ada");
  data.set("lastName", "Lovelace");
  data.set("line1", "1 Analytical Way");
  data.set("line2", "Suite 2");
  data.set("city", "London");
  data.set("region", "LDN");
  data.set("postalCode", "W1");
  data.set("country", "United Kingdom");
  data.set("phone", "555");
  return data;
}

describe("saveAddressAction", () => {
  beforeEach(() => {
    vi.mocked(getSessionMember).mockReset();
    vi.mocked(saveAddress).mockReset();
    vi.mocked(redirect).mockClear();
    vi.mocked(revalidatePath).mockClear();
    vi.mocked(getSessionMember).mockResolvedValue(member);
  });

  it("redirects to the summary only after the address is stored", async () => {
    const order: string[] = [];
    vi.mocked(saveAddress).mockImplementation(async () => {
      order.push("save");
      return {
        id: "address-1",
        kind: "billing",
        fullName: "Ada Lovelace",
        line1: "1 Analytical Way",
        line2: "Suite 2",
        city: "London",
        region: "LDN",
        postalCode: "W1",
        country: "United Kingdom",
        phone: "555",
      };
    });
    vi.mocked(redirect).mockImplementation((url: string) => {
      order.push(`redirect:${url}`);
      const error = new Error(`NEXT_REDIRECT:${url}`);
      (error as Error & { digest: string }).digest = `NEXT_REDIRECT;replace;${url};307;`;
      throw error;
    });

    await expect(saveAddressAction(idleForm, addressData("billing"))).rejects.toThrow(/NEXT_REDIRECT/);
    expect(order).toEqual(["save", "redirect:/my-account/addresses?saved=billing"]);
    expect(vi.mocked(revalidatePath).mock.calls.map((call) => call[0])).toEqual([
      "/my-account/addresses",
      "/my-account",
      "/my-account/addresses/billing",
    ]);
    expect(vi.mocked(saveAddress).mock.calls[0]?.[0]).toBe("member-1");
  });

  it("stays in the editor when validation or persistence fails", async () => {
    const invalid = addressData("shipping");
    invalid.set("line1", " ");
    const validation = await saveAddressAction(idleForm, invalid);
    expect(validation.status).toBe("error");
    expect(vi.mocked(saveAddress)).not.toHaveBeenCalled();
    expect(vi.mocked(redirect)).not.toHaveBeenCalled();

    vi.mocked(saveAddress).mockRejectedValue(new Error("connection reset"));
    const failure = await saveAddressAction(idleForm, addressData("shipping"));
    expect(failure).toMatchObject({ status: "error", message: "The address could not be saved. Try again." });
    expect(vi.mocked(redirect)).not.toHaveBeenCalled();
    expect(vi.mocked(revalidatePath)).not.toHaveBeenCalled();

    vi.mocked(saveAddress).mockResolvedValue(undefined as never);
    const missing = await saveAddressAction(idleForm, addressData("shipping"));
    expect(missing.status).toBe("error");
    expect(vi.mocked(redirect)).not.toHaveBeenCalled();
  });

  it("does not save an address without a session", async () => {
    vi.mocked(getSessionMember).mockResolvedValue(null);
    const result = await saveAddressAction(idleForm, addressData("billing"));
    expect(result).toMatchObject({ status: "error", message: "Sign in to continue." });
    expect(vi.mocked(saveAddress)).not.toHaveBeenCalled();
    expect(vi.mocked(redirect)).not.toHaveBeenCalled();
  });
});
