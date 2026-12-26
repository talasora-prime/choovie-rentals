// Small texts about a title. Safe in the browser.
import type { TitleCard } from "@/lib/catalog/types";

/** 162 -> "2h 42m" */
export function runtimeText(minutes: number | null): string | null {
  if (!minutes) return null;
  const hours = Math.floor(minutes / 60);
  return [hours ? `${hours}h` : "", minutes % 60 ? `${minutes % 60}m` : ""].filter(Boolean).join(" ");
}

/** "2027-03-03" -> "March 3, 2027", or "Mar 3" when short. */
export function dayText(day: string, short = false): string {
  const date = new Date(`${day}T00:00:00Z`);
  return date.toLocaleDateString("en-US", { timeZone: "UTC", month: short ? "short" : "long", day: "numeric", year: short ? undefined : "numeric" });
}

/** When the disc came out, not the film. Nothing when we don't know it. */
export function discDate(day: string | null, today: string): string {
  if (!day) return "";
  const text = new Date(`${day}T00:00:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", month: "short", day: "numeric", year: "numeric" });
  return `${day > today ? "Disc comes out" : "Disc released"} ${text}`;
}

export const fullName = (title: Pick<TitleCard, "name" | "discLabel">) => (title.discLabel ? `${title.name}, ${title.discLabel}` : title.name);

export const inStock = (title: Pick<TitleCard, "discs">) => title.discs.some((disc) => disc.available > 0);

/** The one line under a poster that a visitor should not miss. */
export function stockNote(title: TitleCard): string | undefined {
  if (title.comingSoon) return title.releaseDate ? `Coming ${dayText(title.releaseDate)}` : "Release date to follow";
  return inStock(title) ? undefined : "Out of stock";
}

/** "Season 2, disc 1" -> { season: "Season 2", disc: "Disc 1", order: 1 } */
export function splitDiscLabel(label: string | null): { season: string; disc: string; order: number } {
  const [season = "", disc = ""] = (label ?? "").split(", ");
  return { season, disc: disc ? disc[0]!.toUpperCase() + disc.slice(1) : "", order: Number.parseInt(disc.replace(/\D/g, ""), 10) || 0 };
}

export const plural = (count: number, one: string, many = `${one}s`) => `${count.toLocaleString("en-US")} ${count === 1 ? one : many}`;
