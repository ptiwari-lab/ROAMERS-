import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // `npm run preview:local` builds into its own folder so its test settings never mix with the normal build.
  distDir: process.env.TRIPSPLIT_DIST_DIR || ".next",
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
