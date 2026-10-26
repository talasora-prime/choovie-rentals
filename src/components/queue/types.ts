import type { Format } from "@/lib/catalog";
import type { QueueLimits } from "@/lib/queue/limits";

export type QueueRow = {
  discId: string;
  position: number;
  slug: string;
  name: string;
  kind: "movie" | "show";
  year: number | null;
  rating: string | null;
  runtimeLabel: string;
  format: string;
  poster: [string, string];
  posterSrc?: string;
};

export type CatalogChoice = {
  slug: string;
  name: string;
  kind: "movie" | "show";
  year: number;
  rating: string;
  runtime: string;
  formats: Format[];
  poster: [string, string];
  posterSrc?: string;
  synopsis?: string;
  genres?: string[];
};

export type QueuePayload = {
  items: QueueRow[];
  limits: QueueLimits;
  error?: string;
  code?: string;
  redirectTo?: string;
};
