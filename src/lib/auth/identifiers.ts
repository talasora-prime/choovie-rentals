const USERNAME = /^[a-z0-9](?:[a-z0-9._-]{1,30}[a-z0-9])$/i;
const LOCAL_PART = /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+$/i;
const DOMAIN_LABEL = /^[a-z0-9-]+$/i;

export function normalizeEmail(value: string): string {
  return value.trim().toLowerCase();
}

export function normalizeUsername(value: string): string {
  return value.trim();
}

export function isEmailIdentifier(value: string): boolean {
  return value.includes("@");
}

/**
 * Format check only. It does not prove the mailbox exists or that the person owns it.
 * Plus tags and subdomains are accepted. Provider and TLD allow-lists are not used.
 */
export function emailError(value: string): string | null {
  const email = normalizeEmail(value);
  if (!email) return "Enter your email address.";
  if (email.length > 254) return "That email address doesn't look right. Check the spelling.";
  const at = email.indexOf("@");
  if (at <= 0 || at !== email.lastIndexOf("@")) return "That email address doesn't look right. Check the spelling.";
  const local = email.slice(0, at);
  const domain = email.slice(at + 1);
  if (local.length > 64 || domain.length > 253) return "That email address doesn't look right. Check the spelling.";
  if (!LOCAL_PART.test(local) || local.startsWith(".") || local.endsWith(".") || local.includes("..")) {
    return "That email address doesn't look right. Check the spelling.";
  }
  const labels = domain.split(".");
  if (labels.length < 2) return "That email address doesn't look right. Check the spelling.";
  for (const label of labels) {
    if (!label || label.length > 63 || !DOMAIN_LABEL.test(label) || label.startsWith("-") || label.endsWith("-")) {
      return "That email address doesn't look right. Check the spelling.";
    }
  }
  if (!/^[a-z]{2,63}$/i.test(labels[labels.length - 1] ?? "")) return "That email address doesn't look right. Check the spelling.";
  return null;
}

/** Login and reset accept a username, or an email when the value contains @. */
export function identifierError(value: string): string | null {
  const identifier = value.trim();
  if (!identifier) return "Enter your email address or username.";
  if (isEmailIdentifier(identifier)) {
    const problem = emailError(identifier);
    return problem === "Enter your email address." ? "That email address doesn't look right. Check the spelling." : problem;
  }
  if (usernameError(identifier)) return "That doesn't look like an email address or username. Check the spelling.";
  return null;
}

export function requiredPassword(value: string): string | null {
  if (!value) return "Enter your password.";
  return passwordError(value);
}

export function usernameError(value: string): string | null {
  const username = normalizeUsername(value);
  if (!USERNAME.test(username)) {
    return "Use 3 to 32 characters: letters, digits, dots, underscores, or hyphens. Start and end with a letter or digit.";
  }
  return null;
}

/**
 * Login name for a new email-only registration.
 * Lowercase the local part, drop characters the username rules do not allow
 * (`+` in dhan+qa becomes dhanqa), collapse repeated dots, underscores, or
 * hyphens, and trim those separators from the ends. An empty result becomes
 * "user". Shorter than 3 characters gains a "1" until it is 3. Longer than 28
 * characters is cut to 28 so a numeric collision suffix still fits in 32.
 * This is not a random id and it is not derived from the display name.
 */
export function usernameFromEmail(email: string): string {
  const normalized = normalizeEmail(email);
  const at = normalized.indexOf("@");
  const local = at > 0 ? normalized.slice(0, at) : "";
  let base = local.replace(/[^a-z0-9._-]/g, "");
  base = base.replace(/[._-]{2,}/g, (run) => run[0] ?? "");
  base = base.replace(/^[._-]+|[._-]+$/g, "");
  if (!base) base = "user";
  while (base.length < 3) base += "1";
  if (base.length > 28) base = base.slice(0, 28).replace(/[._-]+$/g, "");
  while (base.length < 3) base += "1";
  return base;
}

/** attempt 0 is the base. Later attempts append 2, 3, 4… and keep the prefix. */
export function usernameWithSuffix(base: string, attempt: number): string {
  const root = usernameError(base) ? "user" : base;
  if (attempt <= 0) return root;
  const suffix = String(attempt + 1);
  let stem = root.slice(0, Math.max(1, 32 - suffix.length)).replace(/[._-]+$/g, "");
  if (stem.length < 3) stem = `${stem}user`.replace(/[^a-z0-9]/g, "").slice(0, 3).padEnd(3, "1");
  const candidate = `${stem.slice(0, 32 - suffix.length)}${suffix}`;
  return usernameError(candidate) ? `user${suffix}` : candidate;
}

/** Implementation guard. This is not a new product password policy. */
export function passwordError(value: string): string | null {
  if (value.length < 8) return "Use at least 8 characters.";
  if (value.length > 200) return "Use at most 200 characters.";
  return null;
}
