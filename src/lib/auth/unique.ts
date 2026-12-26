/** The name of the unique rule the database refused, or null for any other error. */
export function brokenUniqueRule(error: unknown): string | null {
  for (let current = error, depth = 0; current && typeof current === "object" && depth < 5; depth += 1) {
    const { code, constraint_name: name, cause } = current as { code?: string; constraint_name?: string; cause?: unknown };
    if (code === "23505") return name ?? "";
    current = cause;
  }
  return null;
}
