import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // A self-contained server in .next/standalone, so the Docker image ships without node_modules.
  output: "standalone",
  poweredByHeader: false,
  // HTML reaches the visitor with this gzip (src/lib/no-transform.ts). Cloudflare turns the rest into Brotli.
  compress: true,
  // The site makes its own picture sizes. This closes /_next/image, where anyone could make the server resize pictures.
  images: { unoptimized: true },
  // src/proxy.ts removes the last slash together with other old-address changes, so a link needs one redirect and not two.
  skipTrailingSlashRedirect: true,
  // A tab opened before a deploy loads the new version instead of asking for files that are gone.
  deploymentId: process.env.APP_COMMIT || undefined,
  // A page fetched before the click is used for at most this long, so its stock is never old.
  experimental: { staleTimes: { static: 30, dynamic: 0 } },
  // Fixed headers for everything, also hashed files. The content security policy and noindex are in src/proxy.ts.
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Strict-Transport-Security", value: "max-age=31536000" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
          { key: "Permissions-Policy", value: 'camera=(), microphone=(), geolocation=(), usb=(), payment=(self "https://js.stripe.com")' },
        ],
      },
      {
        // Files in public/ have no hash in their name: a day in the browser. /_next and /media set a year themselves.
        source: "/:file((?!_next/|media/).*\\.(?:svg|png|jpg|webp|avif|ico|woff2))",
        headers: [{ key: "Cache-Control", value: "public, max-age=86400" }],
      },
    ];
  },
};

export default nextConfig;
