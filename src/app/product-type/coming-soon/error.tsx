"use client";

import { ComingSoonIntro, comingPageClass } from "@/components/coming-soon/ComingSoonCatalog";

export default function ComingSoonError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <section className={comingPageClass}>
      <ComingSoonIntro />
      <div className="mt-8 rounded-lg border border-red-400/70 bg-red-950/40 px-6 py-5" role="alert">
        <h2 className="text-xl font-semibold">Coming soon movies could not be loaded</h2>
        <p className="mt-2 text-sm text-white/80">The catalog did not respond. Your filters are still in the address bar.</p>
        <button type="button" className="btn mt-4" onClick={() => reset()}>
          Try again
        </button>
      </div>
    </section>
  );
}
