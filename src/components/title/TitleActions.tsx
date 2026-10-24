"use client";

import { useRouter } from "next/navigation";
import { createContext, useContext, useEffect, useId, useRef, useState, type ReactNode } from "react";
import type { Format } from "@/lib/catalog";

const TitleFormatContext = createContext<{ format: Format | ""; choose: (format: Format) => void } | null>(null);

function storageKey(slug: string) {
  return `choovie-format:${slug}`;
}

/** One format choice for the mobile and desktop copies of a title page. */
export function TitleFormatProvider({ slug, formats, children }: { slug: string; formats: Format[]; children: ReactNode }) {
  const [format, setFormat] = useState<Format | "">(formats[0] ?? "");
  useEffect(() => {
    try {
      const saved = sessionStorage.getItem(storageKey(slug));
      if (saved && formats.includes(saved as Format)) setFormat(saved as Format);
    } catch {
      // Storage can be blocked. The in-memory choice still works.
    }
  }, [slug, formats]);
  function choose(next: Format) {
    setFormat(next);
    try {
      sessionStorage.setItem(storageKey(slug), next);
    } catch {
      // Storage can be blocked. The in-memory choice still works.
    }
  }
  return <TitleFormatContext.Provider value={{ format, choose }}>{children}</TitleFormatContext.Provider>;
}

function visibleFormat(item: Format, layout: "mobile" | "desktop") {
  if (item === "4K UHD") return "4k UHD";
  if (item === "Blu-Ray") return layout === "mobile" ? "Blu-ray" : "Blu-Ray";
  return item;
}

function PlayIcon() {
  return (
    <svg viewBox="0 0 16 16" className="h-4 w-4 shrink-0" aria-hidden="true">
      <rect width="16" height="16" rx="3" fill="#7CA0C1" />
      <path d="M6.2 4.4 11.6 8 6.2 11.6Z" fill="#fff" />
    </svg>
  );
}

export function TitleActions({
  slug,
  formats,
  trailerUrl,
  layout = "desktop",
}: {
  slug: string;
  formats: Format[];
  trailerUrl?: string;
  layout?: "mobile" | "desktop";
}) {
  const router = useRouter();
  const groupName = useId();
  const shared = useContext(TitleFormatContext);
  const [localFormat, setLocalFormat] = useState<Format | "">(formats[0] ?? "");
  const format = shared?.format ?? localFormat;
  const formatRef = useRef(format);
  formatRef.current = format;
  const [pending, setPending] = useState(false);
  const [queuePending, setQueuePending] = useState(false);
  const [error, setError] = useState("");
  const [added, setAdded] = useState("");

  useEffect(() => {
    setAdded("");
    setError("");
  }, [format]);

  function choose(next: Format) {
    if (shared) shared.choose(next);
    else setLocalFormat(next);
    setError("");
    setAdded("");
  }

  async function addToCart() {
    if (pending) return;
    if (!format) {
      setError("Choose a format.");
      setAdded("");
      return;
    }
    const chosen = format;
    setPending(true);
    setError("");
    try {
      const response = await fetch("/api/cart", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ slug, format: chosen }),
      });
      const body = (await response.json().catch(() => null)) as { error?: string; line?: { id?: string } } | null;
      if (response.status === 401) {
        router.push(`/my-account?next=${encodeURIComponent(`/product/${slug}`)}`);
        return;
      }
      if (formatRef.current !== chosen) return;
      if (!response.ok) {
        setAdded("");
        setError(body?.error ?? "The disc could not be added. Try again.");
        return;
      }
      setAdded(body?.line?.id ? `${chosen} is in your cart.` : "Added to your cart.");
      router.refresh();
    } catch {
      setAdded("");
      setError("The disc could not be added. Try again.");
    } finally {
      setPending(false);
    }
  }

  async function addToQueue() {
    if (queuePending) return;
    if (!format) {
      setError("Choose a format.");
      setAdded("");
      return;
    }
    const chosen = format;
    setQueuePending(true);
    setError("");
    try {
      const response = await fetch("/api/queue", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ slug, format: chosen }),
      });
      const body = (await response.json().catch(() => null)) as { error?: string; redirectTo?: string; code?: string } | null;
      if (response.status === 401 || response.status === 403) {
        router.push(body?.redirectTo || (response.status === 401 ? `/my-account?next=${encodeURIComponent(`/product/${slug}`)}` : "/subscribe"));
        return;
      }
      if (formatRef.current !== chosen) return;
      if (response.status === 409) {
        setAdded("");
        setError(body?.error ?? "Queue limit reached");
        return;
      }
      if (!response.ok) {
        setAdded("");
        setError(body?.error ?? "The disc could not be added to your queue. Try again.");
        return;
      }
      setAdded(`${chosen} is in your movie queue.`);
      router.refresh();
    } catch {
      setAdded("");
      setError("The disc could not be added to your queue. Try again.");
    } finally {
      setQueuePending(false);
    }
  }

  const formatControl = `inline-flex cursor-pointer items-center justify-center rounded-[4px] border bg-[#03002b] text-[14px] font-medium leading-5 has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-gold ${
    layout === "desktop" ? "h-12 min-w-[calc(50%-0.375rem)] flex-1 px-2" : "h-11 w-[100px] shrink-0 px-1"
  }`;
  const actionText = "h-12 justify-center rounded-[4px] py-0 text-[14px] font-medium leading-5";
  const secondary = `btn-outline border-[rgba(255,255,255,0.13)] bg-[#03002b] ${actionText}`;

  return (
    <div className="flex flex-col gap-6">
      <div className={layout === "desktop" ? "flex w-full max-w-[360px] flex-col gap-3" : "flex flex-col gap-3"}>
        <p className={`text-[14px] leading-5 ${layout === "mobile" ? "font-semibold" : "font-medium"}`}>{layout === "mobile" ? "Movie format" : "Select format"}</p>
        {formats.length === 0 ? (
          <p className="text-sm text-muted">No format is available for this sample yet.</p>
        ) : (
          <div className={layout === "desktop" ? "flex min-h-12 flex-wrap gap-3" : "flex flex-wrap gap-3"} role="radiogroup" aria-label="Select format">
            {formats.map((item) => (
              <label key={item} className={`${formatControl} ${format === item ? "border-gold" : "border-[rgba(255,255,255,0.13)]"}`}>
                <input
                  type="radio"
                  name={`${slug}-format-${groupName}`}
                  value={item}
                  checked={format === item}
                  onChange={() => choose(item)}
                  className="sr-only"
                />
                {visibleFormat(item, layout)}
              </label>
            ))}
          </div>
        )}
        {layout === "desktop" ? <p className="flex h-7 items-center text-[12px] leading-[18px] text-[rgba(255,255,255,0.66)]">Choose your preferred format</p> : null}
      </div>
      {error ? (
        <p role="alert" className="text-sm text-gold-soft">
          {error}
        </p>
      ) : null}
      {added ? (
        <p role="status" className="text-sm text-muted">
          {added}
        </p>
      ) : null}
      <div className={`flex flex-col border-t border-[rgba(255,255,255,0.13)] ${layout === "mobile" ? "gap-3 pt-4" : "pt-5"}`}>
        {layout === "mobile" ? <p className="text-[14px] font-semibold leading-5">Movie actions</p> : null}
        <div className={layout === "mobile" ? "flex flex-col gap-3" : "flex flex-wrap gap-3"}>
          <button
            type="button"
            className={layout === "mobile" ? `btn w-full px-6 ${actionText}` : `btn w-[148px] shrink-0 px-6 ${actionText}`}
            onClick={addToCart}
            disabled={pending || formats.length === 0}
            aria-busy={pending}
          >
            {pending ? "Adding…" : layout === "mobile" ? "Add to cart" : "Add to Cart"}
          </button>
          <button
            type="button"
            className={layout === "mobile" ? `w-full px-6 ${secondary}` : `w-[210px] shrink-0 px-6 ${secondary}`}
            onClick={addToQueue}
            disabled={queuePending || formats.length === 0}
            aria-busy={queuePending}
          >
            {queuePending ? "Adding…" : "Add to Movie Queue"}
          </button>
          {trailerUrl ? (
            <a href={trailerUrl} className={layout === "mobile" ? `w-full ${secondary}` : `w-[154px] shrink-0 px-3 ${secondary}`} target="_blank" rel="noreferrer">
              {layout === "desktop" ? <PlayIcon /> : null}
              Play Trailer
            </a>
          ) : null}
        </div>
      </div>
    </div>
  );
}
