import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  // The old shopping and cooking history pages were folded into the purchase and menus pages.
  async redirects() {
    return [
      { source: '/shopping', destination: '/purchase', permanent: false },
      { source: '/cooking-history', destination: '/menus', permanent: false },
    ]
  },
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
