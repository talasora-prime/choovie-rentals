/** What somebody typed, without control characters. Postgres refuses a NUL, and its error would repeat the whole text. */
export function cleanText(value: unknown): string {
  return typeof value === "string" ? value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "").trim() : "";
}
