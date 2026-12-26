import { randomInt } from "node:crypto";

// No 0/O, 1/I/L or U, so a code can be read aloud and typed without mistakes.
const ALPHABET = "23456789ABCDEFGHJKMNPQRSTVWXYZ";

/** A new disc code such as CH-7K3QF. Unique in the database; the caller retries on a clash. */
export function newDiscCode(): string {
  let code = "";
  for (let i = 0; i < 5; i += 1) code += ALPHABET[randomInt(ALPHABET.length)];
  return `CH-${code}`;
}

/** Accepts what a scanner or a person types: any case, with or without "CH-", with spaces. Null when it cannot be a code. */
export function normalizeDiscCode(input: string): string | null {
  const text = input.toUpperCase().replace(/[\s-]/g, "");
  const body = text.length === 7 && text.startsWith("CH") ? text.slice(2) : text;
  if (body.length !== 5 || [...body].some((letter) => !ALPHABET.includes(letter))) return null;
  return `CH-${body}`;
}
