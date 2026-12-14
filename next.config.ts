import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Lets several dev servers (or a dev server beside a build) work side by side: NEXT_DIST_DIR=.next-x next dev -p 3190
  distDir: process.env.NEXT_DIST_DIR || ".next",
  allowedDevOrigins: ["127.0.0.1", "localhost"],
  async redirects() {
    // The old plain-text page lives on as the portfolio view.
    return [{ source: "/text", destination: "/portfolio", permanent: true }];
  },
  images: {
    formats: ["image/avif", "image/webp"],
    deviceSizes: [640, 750, 828, 1080, 1200, 1920, 2048],
    imageSizes: [16, 32, 48, 64, 96, 128, 256, 384],
    remotePatterns: [
      {
        protocol: "https",
        hostname: "images.unsplash.com",
      },
      {
        protocol: "https",
        hostname: "sillylittletools.com",
      },
    ],
  },
};

export default nextConfig;
