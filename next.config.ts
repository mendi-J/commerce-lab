import type { NextConfig } from "next";

const securityHeaders = [
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
  {
    key: "Content-Security-Policy",
    value: [
      "default-src 'self'",
      "img-src 'self' data: blob: https:",
      "script-src 'self' 'unsafe-inline'" + (process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : ""),
      "style-src 'self' 'unsafe-inline'",
      "font-src 'self' data:",
      "connect-src 'self'",
      "frame-ancestors 'none'",
      "base-uri 'self'",
      "form-action 'self'",
    ].join("; "),
  },
];

const nextConfig: NextConfig = {
  // Used by the Docker image. The Cloudflare Workers build (OpenNext) ignores it and packages the
  // server output itself, so both deployment targets build from this one config.
  output: "standalone",
  poweredByHeader: false,
  // @prisma/client and .prisma/client stay external so OpenNext can patch the generated client for
  // Workers (https://opennext.js.org/cloudflare/howtos/db).
  serverExternalPackages: ["pdfkit", "bcryptjs", "@prisma/client", ".prisma/client"],
  // Product and avatar images are external URLs or data URLs rendered with <img>; the one
  // next/image use is a small icon. No optimisation service is needed on either platform.
  images: { unoptimized: true },
  // Baked in at build time so /api/health reports exactly which commit is running.
  env: { GIT_COMMIT_SHA: process.env.GIT_COMMIT_SHA ?? "" },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;

// Gives `next dev` access to the Worker bindings declared in wrangler.jsonc (getCloudflareContext),
// matching what the Workers runtime provides. Node.js dev still uses DATABASE_URL (see src/lib/db.ts).
if (process.env.NODE_ENV === "development" && process.env.CF_DEV_BINDINGS !== "false") {
  import("@opennextjs/cloudflare").then((m) => m.initOpenNextCloudflareForDev());
}
