import type { Metadata } from "next";
import localFont from "next/font/local";
import { QueueProvider } from "@/components/queue/QueueProvider";
import { ToastProvider } from "@/components/ui/Toast";
import { SiteHeader } from "@/components/SiteHeader";
import { SiteFooter } from "@/components/SiteFooter";
import { readHeaderAccountLink, getSessionMember } from "@/lib/account/member";
import { getHeaderCartCount } from "@/lib/cart/service";
import { rootMetadata } from "@/lib/seo";
import "./globals.css";

// Two files, self-hosted. Sofia Sans for text, its extra condensed cut for titles: it reads like the spine of a disc case.
const text = localFont({
  src: "../fonts/sofia-sans-latin-wght-normal.woff2",
  variable: "--ff-text",
  display: "swap",
  weight: "1 1000",
  adjustFontFallback: "Arial",
});

const title = localFont({
  src: "../fonts/sofia-sans-extra-condensed-latin-wght-normal.woff2",
  variable: "--ff-title",
  display: "swap",
  weight: "1 1000",
  adjustFontFallback: "Arial",
});

export function generateMetadata(): Metadata {
  return rootMetadata();
}

export const dynamic = "force-dynamic";

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const [link, member] = await Promise.all([readHeaderAccountLink(), getSessionMember()]);
  const cartCount = member ? await getHeaderCartCount(member.id) : 0;
  return (
    <html lang="en" className={`${text.variable} ${title.variable}`}>
      <body className="flex min-h-dvh flex-col">
        <ToastProvider>
          <QueueProvider>
            <SiteHeader accountLabel={link.label} signedIn={link.signedIn} cartCount={cartCount} />
            <main className="min-w-0 flex-1">{children}</main>
            <SiteFooter />
          </QueueProvider>
        </ToastProvider>
      </body>
    </html>
  );
}
