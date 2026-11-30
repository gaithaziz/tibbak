import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const nextConfig: NextConfig = {
  // One self-contained server build for the Docker image (docs/ARCHITECTURE.md › Portability).
  output: "standalone",
  cacheComponents: true,
  partialPrefetching: true,
  poweredByHeader: false,
  // Hash-based script integrity: lets a strict script-src work with cache components, which nonces can't (docs/ARCHITECTURE.md › Security).
  experimental: { sri: { algorithm: "sha256" } },
  // Security headers (docs/ARCHITECTURE.md › Security). HSTS comes from Cloudflare/Render. A script-src CSP
  // needs nonces for Next's inline scripts; until that is set up, lock down framing, forms, plugins and base URI.
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "same-origin" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
          // The script-src policy is set per request in src/proxy.ts (it needs runtime env: storage and Turnstile hosts).
        ],
      },
    ];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

const withNextIntl = createNextIntlPlugin();

export default withNextIntl(nextConfig);
