// A disc as pages show it. No database in here, so it is safe in the browser.
import type { DiscFormat } from "@/lib/catalog/types";

/** ready: a copy is on the shelf. out: all copies are out. soon: not released yet. gone: no longer offered. */
export type DiscState = "ready" | "out" | "soon" | "gone";

/** One disc as the queue, cart and checkout show it. Safe to send to the browser. */
export type DiscView = {
  discId: string;
  slug: string;
  name: string;
  /** "Season 2, disc 1" for TV, else null. */
  discLabel: string | null;
  format: DiscFormat;
  posterKey: string | null;
  posterColor: string | null;
  state: DiscState;
  /** YYYY-MM-DD, only for discs that are not released yet. */
  releaseDay: string | null;
};

/** One format of a title. */
export type FormatOption = { discId: string; format: DiscFormat; inStock: boolean };

/** The name on an order, in an email and for screen readers: a TV disc needs its season and number. */
export function discName(disc: Pick<DiscView, "name" | "discLabel">): string {
  return disc.discLabel ? `${disc.name}, ${disc.discLabel}` : disc.name;
}
