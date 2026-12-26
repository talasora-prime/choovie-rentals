import { splitDiscLabel } from "@/components/site/format";
import type { TitleCard } from "@/lib/catalog/types";

/** The discs of one season together, in the order they are watched. */
export function groupSeasons(titles: TitleCard[]): { key: string; season: string; discs: TitleCard[] }[] {
  const groups = new Map<string, { key: string; season: string; discs: TitleCard[] }>();
  for (const title of titles) {
    const { season } = splitDiscLabel(title.discLabel);
    const key = `${title.name}|${season}`;
    if (!groups.has(key)) groups.set(key, { key, season, discs: [] });
    groups.get(key)!.discs.push(title);
  }
  for (const group of groups.values()) group.discs.sort((a, b) => splitDiscLabel(a.discLabel).order - splitDiscLabel(b.discLabel).order);
  return [...groups.values()];
}
