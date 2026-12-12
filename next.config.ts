import type { NextConfig } from "next";

const enableVercelToolbar = process.env.VERCEL_ENV === "preview";
const toolbarScript = enableVercelToolbar ? " https://vercel.live" : "";
const toolbarStyle = enableVercelToolbar ? " https://vercel.live" : "";
const toolbarFont = enableVercelToolbar
  ? " https://vercel.live https://assets.vercel.com"
  : "";
const toolbarImage = enableVercelToolbar
  ? " https://vercel.live https://vercel.com"
  : "";
const toolbarConnect = enableVercelToolbar
  ? " https://vercel.live wss://ws-us3.pusher.com"
  : "";
const toolbarFrame = enableVercelToolbar ? " https://vercel.live" : "";

// CI uses a disposable Supabase instance on loopback, not a hosted endpoint.
// Do not extend the shipped policy on Vercel or for any non-loopback origin.
const isolatedFeedOrigin = (() => {
  if (
    process.env.E2E_BUILDER_ISOLATED_CONFIRMED !== "yes" ||
    process.env.VERCEL_ENV
  )
    return null;
  try {
    const url = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "");
    return url.protocol === "http:" &&
      ["localhost", "127.0.0.1"].includes(url.hostname)
      ? url.origin
      : null;
  } catch {
    return null;
  }
})();

const contentSecurityPolicy = [
  "default-src 'self'",
  "base-uri 'self'",
  "object-src 'none'",
  "frame-ancestors 'none'",
  "form-action 'self'",
  `script-src 'self' 'unsafe-inline'${toolbarScript}`,
  `style-src 'self' 'unsafe-inline'${toolbarStyle}`,
  `font-src 'self' data:${toolbarFont}`,
  `img-src 'self' data: blob: https:${toolbarImage}`,
  "media-src 'self' blob:",
  `connect-src 'self' https://*.supabase.co wss://*.supabase.co https://generativelanguage.googleapis.com${toolbarConnect}`,
  `frame-src 'self'${toolbarFrame}`,
  "worker-src 'self' blob:",
  "upgrade-insecure-requests",
].join("; ");

const feedMediaOrigin = (() => {
  if (process.env.BUILDER_FEED_PILOT !== "true") return null;
  if (isolatedFeedOrigin) return isolatedFeedOrigin;
  try {
    const url = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "");
    return url.protocol === "https:" && url.hostname.endsWith(".supabase.co")
      ? url.origin
      : null;
  } catch {
    return null;
  }
})();

// Client-side navigation retains the original document's CSP. Login and
// Quests can open Feed without reloading, so the app shell needs the same
// single, deployment-specific media origin.
const testStorageOrigin =
  isolatedFeedOrigin && feedMediaOrigin ? " " + isolatedFeedOrigin : "";
const documentPolicy = contentSecurityPolicy
  .replace(
    "media-src 'self' blob:",
    "media-src 'self' blob:" + (feedMediaOrigin ? " " + feedMediaOrigin : ""),
  )
  .replace("img-src 'self'", "img-src 'self'" + testStorageOrigin)
  .replace("connect-src 'self'", "connect-src 'self'" + testStorageOrigin);

const securityHeaders = [
  { key: "Content-Security-Policy", value: documentPolicy },
  {
    key: "Strict-Transport-Security",
    value: "max-age=31536000; includeSubDomains",
  },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-DNS-Prefetch-Control", value: "off" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin-allow-popups" },
  { key: "Cross-Origin-Resource-Policy", value: "same-site" },
  {
    key: "Permissions-Policy",
    value:
      "camera=(self), microphone=(), geolocation=(), payment=(), usb=(), screen-wake-lock=(self)",
  },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  experimental: { serverActions: { bodySizeLimit: "4mb" } },
  reactStrictMode: true,
  async redirects() {
    return [
      // Retired landing pages lead into the current journey. Owned deep links remain intact.
      ...[
        ["/app", "/real-quests"],
        ["/build", "/real-quests"],
        ["/discover", "/real-quests"],
        ["/mission", "/real-quests"],
        ["/journey", "/real-quests"],
        ["/quests", "/real-quests"],
        ["/profile", "/you"],
        ["/growth", "/you"],
        ["/guide", "/you"],
        ["/projects", "/you"],
        ["/portfolio", "/you"],
        ["/passport", "/you"],
        ["/connect", "/you"],
        ["/connect/collaborations", "/you"],
        ["/opportunities", "/you"],
        ["/play", "/build/play"],
        ["/build/adventures", "/build/play"],
        ["/build/power-district", "/build/play"],
      ].map(([source, destination]) => ({
        source,
        destination,
        permanent: false,
      })),
      {
        source: "/downloads/PipuPath-Lite-1.0.0.apk",
        destination: "/downloads/latest",
        permanent: false,
      },
    ];
  },
  async headers() {
    return [
      { source: "/(.*)", headers: securityHeaders },
      ...(process.env.BUILDER_FEED_PILOT === "true"
        ? [
            {
              source: "/builder-feed/:path*",
              headers: [
                { key: "Cache-Control", value: "private, no-store" },
              ],
            },
          ]
        : []),
      {
        source: "/games/city/:path*",
        headers: [
          {
            key: "Content-Security-Policy",
            value: contentSecurityPolicy.replace(
              "frame-ancestors 'none'",
              "frame-ancestors 'self'",
            ),
          },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
        ],
      },
    ];
  },
};

export default nextConfig;
