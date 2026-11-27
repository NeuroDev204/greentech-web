import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: false,
  // When API_INTERNAL_URL is set (e.g. http://127.0.0.1:5000), /backend/* is proxied to that API so the site
  // and the API share one origin: a single tunnel/domain works for visitors and the admin cookie stays first-party.
  // Pair it with NEXT_PUBLIC_API_URL=/backend.
  async rewrites() {
    const target = process.env.API_INTERNAL_URL;
    return target ? [{ source: "/backend/:path*", destination: target.replace(/\/$/, "") + "/api/:path*" }] : [];
  },
  images: {
    // Next 16 refuses to optimize images served from localhost/private IPs (the dev MinIO at
    // localhost:9000). Allow that in development only; production images come from https://img.gtsol.vn.
    dangerouslyAllowLocalIP: process.env.NODE_ENV !== "production",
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
        hostname: "img.gtsol.vn",
        pathname: "/**",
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
