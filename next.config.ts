import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The live site's URLs, kept so old links and bookmarks still work.
  async redirects() {
    return [
      { source: "/shop", destination: "/product-type/movies", permanent: true },
      { source: "/product-type/regular", destination: "/product-type/movies", permanent: true },
    ];
  },
};

export default nextConfig;
