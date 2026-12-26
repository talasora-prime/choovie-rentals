// First: it fixes the order of the CSS layers for every file after it.
import "./globals.css";
// Here and not in ProblemPage: Next preloads the styles of the not-found page on every page, and the browser warns when they are not used.
import "@/components/errors/problem.css";
import type { Metadata } from "next";
import localFont from "next/font/local";
import { Suspense } from "react";
import { QueueProvider } from "@/components/queue/QueueProvider";
import { readHeaderState } from "@/components/site/header-state";
import { PageFlow } from "@/components/site/PageFlow";
import { SiteFooter } from "@/components/site/SiteFooter";
import { SiteHeader } from "@/components/site/SiteHeader";
import { ToastProvider } from "@/components/ui/Toast";
import { rootMetadata } from "@/lib/seo";

// Two files, self-hosted, cut to the weights 400 to 800 (fonttools). Sofia Sans for text, its extra condensed cut for titles: it reads like the spine of a disc case.
const text = localFont({
  src: "../fonts/sofia-sans-latin-wght-normal.woff2",
  variable: "--ff-text",
  display: "swap",
  weight: "400 800",
  adjustFontFallback: "Arial",
});

const title = localFont({
  src: "../fonts/sofia-sans-extra-condensed-latin-wght-normal.woff2",
  variable: "--ff-title",
  display: "swap",
  weight: "400 800",
  adjustFontFallback: "Arial",
});

export function generateMetadata(): Metadata {
  return rootMetadata();
}

export const viewport = { themeColor: "#020017", colorScheme: "dark" };
export const dynamic = "force-dynamic";

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const state = await readHeaderState();
  // data-scroll-behavior: a new page starts at its top. Without it, Next lets it glide there from the old scroll place.
  return (
    <html lang="en" data-scroll-behavior="smooth" className={`${text.variable} ${title.variable}`}>
      <body className="flex min-h-dvh flex-col">
        <a href="#main" className="site-skip">Skip to content</a>
        <ToastProvider>
          <QueueProvider>
            <Suspense><PageFlow /></Suspense>
            <SiteHeader state={state} />
            <main id="main" tabIndex={-1} className="min-w-0 flex-1">{children}</main>
            <SiteFooter />
          </QueueProvider>
        </ToastProvider>
      </body>
    </html>
  );
}
