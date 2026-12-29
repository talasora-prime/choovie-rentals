// Keys for other uses, made from AUTH_SECRET, so one of them never works in the place of another.
import { createHmac } from "node:crypto";

/** 32 bytes that belong to this purpose only. A new AUTH_SECRET makes other keys: open links and set-up phone apps stop working. */
export function keyFor(purpose: "confirm-email" | "two-step"): Buffer {
  const secret = process.env.AUTH_SECRET || (process.env.NODE_ENV === "development" ? "choovie-local-development-secret" : "");
  if (!secret) throw new Error("AUTH_SECRET is not set.");
  return createHmac("sha256", secret).update(`choovie:${purpose}`).digest();
}
