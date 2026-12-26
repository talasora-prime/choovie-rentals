// Our own poster files. scripts/build-posters.ts writes them to MEDIA_DIR, /media serves them. Safe to import in the browser.

/** 400 is for the catalog grid (196 px) on a laptop with a 2x screen: a third fewer bytes than 540. */
export const POSTER_WIDTHS = [160, 240, 360, 400, 540, 780] as const;
export const BACKDROP_WIDTHS = [640, 1280] as const;

/** Poster key: "<slug>-<8 hex of the source file>". A new poster gets a new key, so files can be cached for a year. */
export const MEDIA_KEY = /^[a-z0-9][a-z0-9-]{0,120}-[0-9a-f]{8}$/;

export function posterUrl(key: string, width: (typeof POSTER_WIDTHS)[number], type: "avif" | "webp" = "webp"): string {
  return `/media/p/${key}-${width}.${type}`;
}

export function posterSrcSet(key: string, type: "avif" | "webp"): string {
  return POSTER_WIDTHS.map((width) => `${posterUrl(key, width, type)} ${width}w`).join(", ");
}

export function backdropUrl(key: string, width: (typeof BACKDROP_WIDTHS)[number], type: "avif" | "webp" = "webp"): string {
  return `/media/b/${key}-${width}.${type}`;
}

export function backdropSrcSet(key: string, type: "avif" | "webp"): string {
  return BACKDROP_WIDTHS.map((width) => `${backdropUrl(key, width, type)} ${width}w`).join(", ");
}
