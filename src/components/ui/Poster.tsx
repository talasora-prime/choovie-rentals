import { posterSrcSet, posterUrl } from "@/lib/media";

/** On a 3x phone a poster at 2x looks the same and is half the bytes, so there it asks for two thirds of its width. */
export function sharpEnough(sizes: string): string {
  const parts = sizes.split(",").map((part) => /^(\(.+\) )?(\S+)$/.exec(part.trim())!);
  const dense = parts.map(([, when, width]) => `${when ? `${when}and ` : ""}(min-resolution: 2.5dppx) calc(${width} * 0.67)`);
  return [...dense, sizes].join(", ");
}

/**
 * A film poster from our own files, 2:3, with its place reserved. `sizes` says how wide it is shown.
 * Every current browser takes the AVIF set; the one WebP file is for the few that can't. Use alt="" when the name stands next to it. `priority` only for posters on the first screen.
 */
export function Poster({
  posterKey, color, alt, sizes, priority = false, className = "",
}: {
  posterKey: string | null;
  color?: string | null;
  alt: string;
  sizes: string;
  priority?: boolean;
  className?: string;
}) {
  return (
    <span className={`ui-poster ${className}`} style={{ backgroundColor: color ?? undefined }}>
      {posterKey ? (
        <picture>
          <source type="image/avif" srcSet={posterSrcSet(posterKey, "avif")} sizes={sharpEnough(sizes)} />
          <img
            src={posterUrl(posterKey, 360)}
            alt={alt}
            width={360}
            height={540}
            loading={priority ? "eager" : "lazy"}
            fetchPriority={priority ? "high" : undefined}
            decoding={priority ? "sync" : "async"}
          />
        </picture>
      ) : (
        <span className="ui-poster-name">{alt}</span>
      )}
    </span>
  );
}
