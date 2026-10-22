import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // A self-contained server in .next/standalone, so the Docker image ships without node_modules.
  output: "standalone",
  poweredByHeader: false,
  // The live site's URLs, kept so old links and bookmarks still work.
  async redirects() {
    return [
      { source: "/shop", destination: "/product-type/movies", permanent: true },
      { source: "/product-type/regular", destination: "/product-type/movies", permanent: true },
    ];
  },
  async headers() {
    return [
      {
        source: "/auth/posters/:path*",
        headers: [{ key: "Cache-Control", value: "public, max-age=86400" }],
      },
    ];
  },
};

export default nextConfig;
