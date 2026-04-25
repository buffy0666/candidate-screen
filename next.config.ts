import type { NextConfig } from "next";

// Keep dev and prod build artifacts in separate directories. Sharing one
// distDir between `next dev` and `next build` / `next start` corrupts the
// build manifest (dev rewrites it with unhashed asset paths that prod never
// emits), which surfaces as 404s on /_next/static/css/app/layout.css and
// missing vendor chunks like @swc.js when the prod server is later started.
const distDir = process.env.NEXT_DEV_MODE === "1" ? ".next-dev" : ".next";

const nextConfig: NextConfig = {
  distDir,
  experimental: {
    serverActions: {
      bodySizeLimit: "15mb",
    },
  },
  serverExternalPackages: ["pdf-parse"],
};

export default nextConfig;
