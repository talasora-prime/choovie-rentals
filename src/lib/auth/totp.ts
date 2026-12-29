// The six digits of a phone app (RFC 6238: SHA-1, 30 seconds), as Google Authenticator, 1Password and others make them.
import { createHmac, timingSafeEqual } from "node:crypto";

const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const STEP_MS = 30_000;

export function base32(bytes: Uint8Array): string {
  let bits = "";
  for (const byte of bytes) bits += byte.toString(2).padStart(8, "0");
  return (bits.match(/.{1,5}/g) ?? []).map((five) => LETTERS[parseInt(five.padEnd(5, "0"), 2)]).join("");
}

export const stepAt = (at: Date): number => Math.floor(at.getTime() / STEP_MS);

export function codeFor(secret: Uint8Array, step: number): string {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const hash = createHmac("sha1", secret).update(counter).digest();
  return String((hash.readUInt32BE(hash[19]! & 15) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}

/** The time step this code belongs to, or null. Half a minute early or late is fine: phone clocks differ. */
export function matchingStep(secret: Uint8Array, code: string, at: Date): number | null {
  if (!/^\d{6}$/.test(code)) return null;
  const here = stepAt(at);
  return [here, here - 1, here + 1].find((step) => timingSafeEqual(Buffer.from(codeFor(secret, step)), Buffer.from(code))) ?? null;
}
