const USERNAME = /^[a-z0-9](?:[a-z0-9._-]{1,30}[a-z0-9])$/i;

export function normalizeEmail(value: string): string {
  return value.trim().toLowerCase();
}

export function normalizeUsername(value: string): string {
  return value.trim();
}

export function isEmailIdentifier(value: string): boolean {
  return value.includes("@");
}

export function emailError(value: string): string | null {
  const email = normalizeEmail(value);
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return "Enter a valid email address.";
  }
  return null;
}

export function usernameError(value: string): string | null {
  const username = normalizeUsername(value);
  if (!USERNAME.test(username)) {
    return "Use 3 to 32 characters: letters, digits, dots, underscores, or hyphens. Start and end with a letter or digit.";
  }
  return null;
}

/** Implementation guard. This is not a new product password policy. */
export function passwordError(value: string): string | null {
  if (value.length < 8) return "Use at least 8 characters.";
  if (value.length > 200) return "Use at most 200 characters.";
  return null;
}
