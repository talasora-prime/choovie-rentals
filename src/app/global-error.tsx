"use client";

import { SUPPORT_EMAIL } from "@/lib/support";

const link = { color: "#fff", textDecorationColor: "#c9953a", textUnderlineOffset: 4 };

/** Only when the layout itself fails. It brings its own page and styles, because nothing else can be trusted to load. */
export default function GlobalError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <html lang="en">
      <body style={{ margin: 0, minHeight: "100vh", background: "#020017", color: "#fff", font: "17px/1.55 system-ui, sans-serif" }}>
        <title>Choovie Rentals didn&apos;t load</title>
        <meta name="robots" content="noindex" />
        <main style={{ maxWidth: 560, margin: "0 auto", padding: "64px 20px" }}>
          <img src="/choovie-logo.svg" alt="Choovie" width={236} height={45} />
          <h1 style={{ margin: "48px 0 12px", fontSize: 36, fontWeight: 700, lineHeight: 1.1 }}>The site didn&apos;t load</h1>
          <p style={{ color: "#cfcce2" }}>The problem is on our side. Try again in a moment. If it keeps happening, email {SUPPORT_EMAIL}.</p>
          <button type="button" onClick={() => retry()} style={{ minHeight: 50, marginTop: 8, padding: "10px 24px", border: 0, borderRadius: 6, background: "#c9953a", color: "#140d00", font: "600 17px/1.2 system-ui, sans-serif", cursor: "pointer" }}>
            Try again
          </button>
          <form action="/product-type/movies" role="search" style={{ marginTop: 40 }}>
            <label htmlFor="search" style={{ display: "block", marginBottom: 6, fontWeight: 600 }}>Search movies and shows</label>
            <input id="search" name="s" type="search" required style={{ boxSizing: "border-box", width: "100%", minHeight: 50, padding: "0 14px", border: "1.5px solid #6f699a", borderRadius: 6, background: "#0c0828", color: "#fff", fontSize: 17 }} />
          </form>
          <p style={{ display: "flex", gap: 28, marginTop: 24, lineHeight: "44px" }}>
            <a href="/" style={link}>Home</a>
            <a href="/faq" style={link}>FAQ</a>
          </p>
        </main>
      </body>
    </html>
  );
}
