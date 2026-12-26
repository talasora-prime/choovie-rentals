// Starter data. We do not know Choovie's real shelf, so formats, sound, disc counts, stock and costs follow these simple rules
// and every disc is marked previewData = true until Choovie's own list replaces it.
//
//   Formats      coming soon: 4K UHD + Blu-ray (the announced edition). Films: before 1970 Blu-ray + DVD, after that 4K UHD + Blu-ray,
//                from 2016 also DVD. Shows: before 2016 Blu-ray + DVD, after that 4K UHD + Blu-ray.
//   Picture      4K UHD: HDR10, from 2016 also Dolby Vision.
//   Sound        4K UHD: Dolby Atmos from 2013. Other 4K and Blu-ray: DTS-HD Master Audio. DVD: Dolby Digital.
//   Copies       new films (this year and last) 6, others 3, older 4K 2. Coming soon 0 (the import sees to that).
//   Replacement  4K 2999, Blu-ray 1999, 3D 2999, DVD 1499 cents. Boutique labels 1000 more.
//   TV discs     3 for a season of up to 10 episodes, otherwise 4.
import type { DiscFormat } from "../../src/lib/catalog/types";

const NOW = 2026;
const COST: Record<DiscFormat, number> = { "4K UHD": 2999, "Blu-Ray": 1999, "Blu-Ray + Blu-Ray 3D": 2999, DVD: 1499 };

export type StarterDisc = { format: DiscFormat; features: string[]; copies: number; replacementCents: number; previewData: true };
type Facts = { kind: "movie" | "show"; year: number; label?: string | null; comingSoon?: boolean };

export function starterFormats({ kind, year, comingSoon }: Facts): DiscFormat[] {
  if (comingSoon) return ["4K UHD", "Blu-Ray"];
  if (kind === "show") return year >= 2016 ? ["4K UHD", "Blu-Ray"] : ["Blu-Ray", "DVD"];
  if (year < 1970) return ["Blu-Ray", "DVD"];
  return year >= 2016 ? ["4K UHD", "Blu-Ray", "DVD"] : ["4K UHD", "Blu-Ray"];
}

export function starterFeatures(format: DiscFormat, year: number): string[] {
  if (format === "DVD") return ["Dolby Digital"];
  if (format !== "4K UHD") return ["DTS-HD Master Audio"];
  return ["HDR10", ...(year >= 2016 ? ["Dolby Vision"] : []), year >= 2013 ? "Dolby Atmos" : "DTS-HD Master Audio"];
}

export function starterDisc(format: DiscFormat, facts: Facts): StarterDisc {
  const copies = facts.year >= NOW - 1 ? 6 : format === "4K UHD" && facts.year < 2000 ? 2 : 3;
  return { format, features: starterFeatures(format, facts.year), copies, replacementCents: COST[format] + (facts.label ? 1000 : 0), previewData: true };
}

export const starterDiscs = (facts: Facts) => starterFormats(facts).map((format) => starterDisc(format, facts));
export const starterDiscCount = (episodes: number) => (episodes <= 10 ? 3 : 4);
