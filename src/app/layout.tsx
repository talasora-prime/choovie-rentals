import type { Metadata } from "next";
import localFont from "next/font/local";
import { SiteHeader } from "@/components/SiteHeader";
import { SiteFooter } from "@/components/SiteFooter";
import { readHeaderAccountLink, getSessionMember } from "@/lib/account/member";
import { getHeaderCartCount } from "@/lib/cart/service";
import "./globals.css";

const libreFranklin = localFont({
  src: "../../public/figma/fonts/libre-franklin-latin.woff2",
  variable: "--font-libre",
  display: "swap",
  weight: "100 900",
  style: "normal",
  adjustFontFallback: "Arial",
  fallback: ["ui-sans-serif", "system-ui", "sans-serif"],
});

const sora = localFont({
  src: "../../public/figma/fonts/sora-latin.woff2",
  variable: "--font-sora",
  display: "swap",
  weight: "100 800",
  style: "normal",
  adjustFontFallback: "Arial",
  fallback: ["ui-sans-serif", "system-ui", "sans-serif"],
});

const inter = localFont({
  src: "../../public/figma/fonts/inter-latin.woff2",
  variable: "--font-inter",
  display: "swap",
  weight: "100 900",
  style: "normal",
  adjustFontFallback: "Arial",
  fallback: ["ui-sans-serif", "system-ui", "sans-serif"],
});

export const metadata: Metadata = {
  title: { default: "Choovie Rentals: 4K Blu-ray & DVD Rentals by Mail", template: "%s | Choovie Rentals" },
  description: "Rent 4K UHD, Blu-ray and DVD discs by mail with a monthly plan. Shipping included both ways.",
};

export const dynamic = "force-dynamic";

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const [link, member] = await Promise.all([readHeaderAccountLink(), getSessionMember()]);
  const cartCount = member ? await getHeaderCartCount(member.id) : 0;
  return (
    <html lang="en" className={`${libreFranklin.variable} ${sora.variable} ${inter.variable}`}>
      <body className="flex min-h-dvh flex-col">
        <SiteHeader accountLabel={link.label} signedIn={link.signedIn} cartCount={cartCount} />
        <main className="min-w-0 flex-1">{children}</main>
        <SiteFooter />
      </body>
    </html>
  );
}
