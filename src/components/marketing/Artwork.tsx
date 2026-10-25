"use client";

import { useState } from "react";
import styles from "./marketing.module.css";

export type ArtworkProps = {
  src?: string;
  alt: string;
  title: string;
  className?: string;
};

/** Noninteractive 2:3 poster. Missing or failed art stays a labeled placeholder, never invented film art. */
export function Artwork({ src, alt, title, className }: ArtworkProps) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const usable = typeof src === "string" && src.length > 0 && failedSrc !== src;

  return (
    <span
      data-artwork=""
      className={[styles.frame, className].filter(Boolean).join(" ")}
    >
      {usable ? (
        <img
          className={styles.image}
          src={src}
          alt={alt}
          loading="lazy"
          onError={() => setFailedSrc(src)}
        />
      ) : (
        <span className={styles.missing} data-artwork-state="missing" role="status" aria-label={`Poster unavailable: ${title}`}>
          <p className={styles.kicker}>Poster unavailable</p>
          <p className={styles.title}>{title}</p>
        </span>
      )}
    </span>
  );
}
