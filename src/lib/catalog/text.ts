/** "WALL·E" = "wall e", "Fast & Furious" = "fast and furious", "Shōgun" = "shogun". For comparing names, never for showing them. */
export function plainName(name: string): string {
  return name
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/['’`]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}
