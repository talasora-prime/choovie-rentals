import { describe, expect, it } from "vitest";
import { emailError, identifierError, usernameFromEmail, usernameWithSuffix } from "@/lib/auth/identifiers";

describe("email format", () => {
  it("accepts ordinary addresses, plus tags, subdomains, and surrounding space", () => {
    for (const value of ["dhan@example.com", " Dhan+QA@Mail.Example.com ", "a.b@sub.example.co"]) {
      expect(emailError(value)).toBeNull();
    }
  });

  it("rejects blank, malformed, and impossible domain labels", () => {
    expect(emailError("  ")).toBe("Enter your email address.");
    for (const value of ["dhan", "dhan@", "@example.com", "dhan@@example.com", "dhan@example", "dhan@.example.com", "dhan@example..com", "dhan@-example.com", "a@b.c"]) {
      expect(emailError(value)).toBe("Enter an email address like name@example.com.");
    }
  });
});

describe("login identifier", () => {
  it("keeps usernames and checks values that contain @ as email", () => {
    expect(identifierError("ada")).toBeNull();
    expect(identifierError("Ada_1")).toBeNull();
    expect(identifierError("ada@example.com")).toBeNull();
    expect(identifierError("ada@")).toBe("Enter an email address like name@example.com.");
    expect(identifierError("ab")).toBe("Enter an email address like name@example.com, or your username.");
  });
});

describe("email prefix usernames", () => {
  it("uses the local part and a numeric suffix only when needed", () => {
    expect(usernameFromEmail("dhan@example.com")).toBe("dhan");
    expect(usernameFromEmail(" Dhan+QA@Example.com ")).toBe("dhanqa");
    expect(usernameFromEmail("ab@example.com")).toBe("ab1");
    expect(usernameFromEmail("a@example.com")).toBe("a11");
    expect(usernameFromEmail(`${"d".repeat(40)}@example.com`)).toHaveLength(28);
    expect(usernameWithSuffix("dhan", 0)).toBe("dhan");
    expect(usernameWithSuffix("dhan", 1)).toBe("dhan2");
    expect(usernameWithSuffix("dhan", 2)).toBe("dhan3");
    expect(usernameWithSuffix("d".repeat(28), 8)).toMatch(/^d+9$/);
  });
});
