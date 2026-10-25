"use client";

import { ShoppingCart } from "lucide-react";
import { useRouter } from "next/navigation";
import { createContext, useContext, useEffect, useId, useRef, useState, type ReactNode } from "react";
import type { Format } from "@/lib/catalog";

const TitleFormatContext = createContext<{ format: Format | ""; choose: (format: Format) => void } | null>(null);

type CartNotice = {
  held: readonly string[];
  status: string;
  hold: (format: string) => void;
  replaceStatus: (message: string) => void;
  clearStatus: () => void;
};

const CartNoticeContext = createContext<CartNotice | null>(null);

function storageKey(slug: string) {
  return `choovie-format:${slug}`;
}

function storedFormat(slug: string, formats: readonly Format[]): Format | null {
  try {
    const saved = sessionStorage.getItem(storageKey(slug));
    if (saved && formats.includes(saved as Format)) return saved as Format;
  } catch {
    // Storage can be blocked. The in-memory choice still works.
  }
  return null;
}

type CartLinePayload = {
  slug?: string;
  title?: string;
  format?: string;
};

type CartPayload = {
  error?: string;
  line?: CartLinePayload;
  lines?: CartLinePayload[];
  alreadyPresent?: unknown;
};

function heldFromLines(slug: string, formats: readonly string[], lines: readonly CartLinePayload[]) {
  const allowed = new Set(formats);
  const next: string[] = [];
  for (const line of lines) {
    if (line.slug !== slug || typeof line.format !== "string" || !allowed.has(line.format) || next.includes(line.format)) continue;
    next.push(line.format);
  }
  return next;
}

/** Re-read the cart when the browser restores this document. A soft navigation remounts instead. */
function usePageRestore(slug: string, formats: readonly string[], replaceHeld: (formats: string[]) => void, clearStatus: () => void, enabled: boolean) {
  const formatsRef = useRef(formats);
  formatsRef.current = formats;
  const replaceRef = useRef(replaceHeld);
  replaceRef.current = replaceHeld;
  const clearRef = useRef(clearStatus);
  clearRef.current = clearStatus;
  const resumeAdds = useRef(new Set<string>());
  const generation = useRef(0);

  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    let disposed = false;

    async function reload(requestGeneration: number) {
      try {
        const response = await fetch("/api/cart", { signal: controller.signal });
        if (disposed || requestGeneration !== generation.current) return;
        if (response.status === 401) {
          replaceRef.current([...resumeAdds.current].filter((format) => formatsRef.current.includes(format)));
          return;
        }
        if (!response.ok) return;
        const body = (await response.json().catch(() => null)) as CartPayload | null;
        if (disposed || requestGeneration !== generation.current || !Array.isArray(body?.lines)) return;
        const next = new Set(heldFromLines(slug, formatsRef.current, body.lines));
        for (const format of resumeAdds.current) {
          if (formatsRef.current.includes(format)) next.add(format);
        }
        for (const format of next) resumeAdds.current.delete(format);
        replaceRef.current([...next]);
      } catch {
        // A failed or aborted restore read leaves the restored button in place.
      }
    }

    function onPageShow(event: PageTransitionEvent) {
      if (!event.persisted) return;
      clearRef.current();
      resumeAdds.current.clear();
      generation.current += 1;
      void reload(generation.current);
    }

    window.addEventListener("pageshow", onPageShow);
    return () => {
      disposed = true;
      controller.abort();
      window.removeEventListener("pageshow", onPageShow);
    };
  }, [slug, enabled]);

  return (format: string) => {
    resumeAdds.current.add(format);
  };
}

/** One format choice, and one cart result, for the mobile and desktop copies of a title page. */
export function TitleFormatProvider({ slug, formats, children }: { slug: string; formats: Format[]; children: ReactNode }) {
  const [format, setFormat] = useState<Format | "">(formats[0] ?? "");
  const [held, setHeld] = useState<string[]>([]);
  const [status, setStatus] = useState("");
  const [scope, setScope] = useState(slug);
  if (scope !== slug) {
    setScope(slug);
    setHeld([]);
    setStatus("");
    setFormat(storedFormat(slug, formats) ?? formats[0] ?? "");
  }
  const noteRestore = usePageRestore(slug, formats, setHeld, () => setStatus(""), true);
  useEffect(() => {
    const saved = storedFormat(slug, formats);
    if (saved) setFormat(saved);
  }, [slug, formats]);
  function choose(next: Format) {
    setFormat(next);
    setStatus("");
    try {
      sessionStorage.setItem(storageKey(slug), next);
    } catch {
      // Storage can be blocked. The in-memory choice still works.
    }
  }
  function hold(next: string) {
    noteRestore(next);
    setHeld((current) => (current.includes(next) ? current : [...current, next]));
  }
  const notice: CartNotice = {
    held,
    status,
    hold,
    replaceStatus: setStatus,
    clearStatus: () => setStatus(""),
  };
  return (
    <TitleFormatContext.Provider value={{ format, choose }}>
      <CartNoticeContext.Provider value={notice}>{children}</CartNoticeContext.Provider>
    </TitleFormatContext.Provider>
  );
}

function visibleFormat(item: Format, kind: "movie" | "show" = "movie") {
  if (item === "4K UHD") return "4k UHD";
  if (kind === "show" && item === "Blu-Ray") return "Blu-ray";
  if (kind === "show" && item === "Blu-Ray + Blu-Ray 3D") return "Blu-ray + Digital";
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

/** Uses the server title and canonical format. A missing alreadyPresent boolean is a new add, never a guess from line.id. */
function cartSentence(line: CartLinePayload | undefined, chosen: string, alreadyPresent: boolean) {
  const format = typeof line?.format === "string" && line.format.trim() ? line.format.trim() : chosen;
  const title = typeof line?.title === "string" ? line.title.trim() : "";
  const subject = title ? `${title} (${format})` : format;
  return alreadyPresent ? `${subject} is already in your cart.` : `${subject} was added to your cart.`;
}

export function TitleActions({
  slug,
  formats,
  trailerUrl,
  layout = "desktop",
  kind = "movie",
}: {
  slug: string;
  formats: Format[];
  trailerUrl?: string;
  layout?: "mobile" | "desktop";
  kind?: "movie" | "show";
}) {
  const router = useRouter();
  const groupName = useId();
  const shared = useContext(TitleFormatContext);
  const notice = useContext(CartNoticeContext);
  const [localFormat, setLocalFormat] = useState<Format | "">(formats[0] ?? "");
  const [localHeld, setLocalHeld] = useState<string[]>([]);
  const [localStatus, setLocalStatus] = useState("");
  const format = shared?.format ?? localFormat;
  const held = notice?.held ?? localHeld;
  const status = notice?.status ?? localStatus;
  const formatRef = useRef(format);
  formatRef.current = format;
  const noticeRef = useRef(notice);
  noticeRef.current = notice;
  const formatsRef = useRef(formats);
  formatsRef.current = formats;
  const [pending, setPending] = useState(false);
  const [queuePending, setQueuePending] = useState(false);
  const [error, setError] = useState("");
  const noteLocalRestore = usePageRestore(
    slug,
    formats,
    setLocalHeld,
    () => {
      if (!noticeRef.current) setLocalStatus("");
    },
    notice === null,
  );

  function remember(next: string) {
    if (!formatsRef.current.includes(next as Format)) return;
    const sharedNotice = noticeRef.current;
    if (sharedNotice) sharedNotice.hold(next);
    else {
      noteLocalRestore(next);
      setLocalHeld((current) => (current.includes(next) ? current : [...current, next]));
    }
  }

  function showStatus(message: string) {
    const sharedNotice = noticeRef.current;
    if (sharedNotice) sharedNotice.replaceStatus(message);
    else setLocalStatus(message);
  }

  function clearStatus() {
    const sharedNotice = noticeRef.current;
    if (sharedNotice) sharedNotice.clearStatus();
    else setLocalStatus("");
  }

  useEffect(() => {
    setError("");
    clearStatus();
  }, [format]);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    (async () => {
      try {
        const response = await fetch("/api/cart", { signal: controller.signal });
        if (!response.ok) return;
        const body = (await response.json().catch(() => null)) as CartPayload | null;
        if (!active || !Array.isArray(body?.lines)) return;
        for (const line of body.lines) {
          if (line.slug === slug && typeof line.format === "string") remember(line.format);
        }
      } catch {
        // A failed or aborted cart read must not block the title page.
      }
    })();
    return () => {
      active = false;
      controller.abort();
    };
  }, [slug]);

  function choose(next: Format) {
    if (shared) shared.choose(next);
    else setLocalFormat(next);
    setError("");
    clearStatus();
  }

  async function addToCart() {
    if (pending) return;
    if (!format) {
      setError("Choose a format.");
      clearStatus();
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
      const body = (await response.json().catch(() => null)) as CartPayload | null;
      if (response.status === 401) {
        router.push(`/my-account?next=${encodeURIComponent(`/product/${slug}`)}`);
        return;
      }
      if (!response.ok) {
        if (formatRef.current !== chosen) return;
        clearStatus();
        setError(body?.error ?? "The disc could not be added. Try again.");
        return;
      }
      remember(chosen);
      if (typeof body?.line?.format === "string") remember(body.line.format);
      // Missing alreadyPresent is not a duplicate. Do not infer one from line.id.
      if (formatRef.current === chosen) {
        const alreadyPresent = typeof body?.alreadyPresent === "boolean" ? body.alreadyPresent : false;
        showStatus(cartSentence(body?.line, chosen, alreadyPresent));
      }
      router.refresh();
    } catch {
      if (formatRef.current !== chosen) return;
      clearStatus();
      setError("The disc could not be added. Try again.");
    } finally {
      setPending(false);
    }
  }

  async function addToQueue() {
    if (queuePending) return;
    if (!format) {
      setError("Choose a format.");
      clearStatus();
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
        clearStatus();
        setError(body?.error ?? "Queue limit reached");
        return;
      }
      if (!response.ok) {
        clearStatus();
        setError(body?.error ?? "The disc could not be added to your queue. Try again.");
        return;
      }
      showStatus(`${chosen} is in your movie queue.`);
      router.refresh();
    } catch {
      if (formatRef.current !== chosen) return;
      clearStatus();
      setError("The disc could not be added to your queue. Try again.");
    } finally {
      setQueuePending(false);
    }
  }

  const inCart = format !== "" && formats.includes(format) && held.includes(format);
  const label = pending ? "Adding…" : inCart ? "Added to Cart" : "Add to Cart";
  // #362621 is the flat selected fill in the 24 Oct QA comparison. The format component's Figma variables had navy and gold, not this fill.
  const formatControl = `inline-flex cursor-pointer items-center justify-center rounded-[4px] border text-[14px] font-medium leading-5 has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-gold-soft ${
    layout === "desktop" ? "h-12 min-w-[calc(50%-0.375rem)] flex-1 px-2" : "h-11 w-[100px] shrink-0 px-1"
  }`;
  const actionText = "h-12 justify-center whitespace-nowrap rounded-[4px] py-0 text-[14px] font-medium leading-5";
  const secondary = `btn-outline border-[rgba(255,255,255,0.13)] bg-[#03002b] ${actionText}`;

  return (
    <div className="flex flex-col gap-6">
      <div className={layout === "desktop" ? "flex w-full max-w-[360px] flex-col gap-3" : "flex flex-col gap-3"}>
        <p className={`text-[14px] leading-5 ${layout === "mobile" ? "font-semibold" : "font-medium"}`}>{layout === "mobile" ? (kind === "show" ? "Show format" : "Movie format") : "Select format"}</p>
        {formats.length === 0 ? (
          <p className="text-sm text-muted">No format is available for this sample yet.</p>
        ) : (
          <div className={layout === "desktop" ? "flex min-h-12 flex-wrap gap-3" : "flex flex-wrap gap-3"} role="radiogroup" aria-label="Select format">
            {formats.map((item) => (
              <label key={item} className={`${formatControl} ${format === item ? "border-gold bg-[#362621] text-gold" : "border-[rgba(255,255,255,0.13)] bg-[#03002b] text-white hover:border-gold"}`}>
                <input
                  type="radio"
                  name={`${slug}-format-${groupName}`}
                  value={item}
                  checked={format === item}
                  onChange={() => choose(item)}
                  className="sr-only"
                />
                {visibleFormat(item, kind)}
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
      {status ? (
        <p role="status" className="text-sm text-muted">
          {status}
        </p>
      ) : null}
      <div className={`flex flex-col border-t border-[rgba(255,255,255,0.13)] ${layout === "mobile" ? "gap-3 pt-4" : "pt-5"}`}>
        {layout === "mobile" ? <p className="text-[14px] font-semibold leading-5">{kind === "show" ? "Show actions" : "Movie actions"}</p> : null}
        <div className={layout === "mobile" ? "flex flex-col gap-3" : "flex flex-wrap gap-3"}>
          <button
            type="button"
            className={layout === "mobile" ? `btn w-full px-6 disabled:cursor-not-allowed disabled:opacity-50 ${actionText}` : `btn w-max min-w-[148px] shrink-0 px-6 disabled:cursor-not-allowed disabled:opacity-50 ${actionText}`}
            onClick={addToCart}
            disabled={pending || formats.length === 0 || !format}
            aria-busy={pending}
          >
            {label === "Added to Cart" ? <ShoppingCart size={14} aria-hidden="true" className="shrink-0" /> : null}
            {label}
          </button>
          <button
            type="button"
            className={layout === "mobile" ? `w-full px-6 disabled:cursor-not-allowed disabled:opacity-50 ${secondary}` : `w-[210px] shrink-0 px-6 disabled:cursor-not-allowed disabled:opacity-50 ${secondary}`}
            onClick={addToQueue}
            disabled={queuePending || formats.length === 0 || !format}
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
