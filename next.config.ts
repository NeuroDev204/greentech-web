import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: false,
  // The dev server otherwise refuses its JS/HMR resources when the site is opened through a Cloudflare quick tunnel.
  allowedDevOrigins: ["*.trycloudflare.com"],
  images: {
    // Next 16 refuses to optimize images served from localhost/private IPs (the dev MinIO at
    // localhost:9000). Allow that in development only; production images come from https://img.gtsol.vn.
    // (ALLOW_LOCAL_IMAGES=1 keeps this on for a production build that is served from this machine.)
    dangerouslyAllowLocalIP: process.env.NODE_ENV !== "production" || process.env.ALLOW_LOCAL_IMAGES === "1",
    remotePatterns: [
      {
        protocol: "https",
        hostname: "images.prismic.io",
        pathname: "/**",
      },
      {
        protocol: "https",
        hostname: "images.unsplash.com",
        pathname: "/**",
      },
      {
        protocol: "http",
        hostname: "localhost",
        port: "5000",
        pathname: "/uploads/**",
      },
      {
        protocol: "https",
        hostname: "*.amazonaws.com",
        pathname: "/**",
      },
      {
        protocol: "https",
        hostname: "*.r2.dev",
        pathname: "/**",
      },
      {
        protocol: "https",
        hostname: "img.gtsol.vn",
        pathname: "/**",
      },
      {
        // product images served by this machine through Caddy (api.gtsol.vn/greentech/...)
        protocol: "https",
        hostname: "api.gtsol.vn",
        pathname: "/greentech/**",
      },
      {
        protocol: "http",
        hostname: "localhost",
        port: "9000",
        pathname: "/**",
      },
    ],
  },
};

export default nextConfig;
