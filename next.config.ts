import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  distDir: process.env.KAYAX_NEXT_DIST_DIR || ".next",
  poweredByHeader: false,
  serverExternalPackages: ["better-sqlite3", "sqlite-vec", "pdf-parse", "@napi-rs/canvas"],
  experimental: { cpus: 2 },
  async headers() {
    return ["/management/:path*", "/api/management/:path*", "/:locale/labs/vibedetector", "/api/vibedetector/:path*"].map(source => ({ source, headers: [
      { key: "Cache-Control", value: "private, no-store" },
      { key: "X-Robots-Tag", value: "noindex, nofollow" },
      { key: "X-Frame-Options", value: "DENY" },
    ] }));
  },
  async redirects() {
    return [
      { source: "/", destination: "/en", permanent: false },
      { source: "/:locale(fr|en)/store", destination: "/:locale/labs", permanent: true },
      { source: "/:locale(fr|en)/store/:path+", destination: "/:locale/labs/:path+", permanent: true },
    ];
  },
  turbopack: {
    root: __dirname,
  },
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "images.unsplash.com" },
    ],
  },
};

export default nextConfig;
