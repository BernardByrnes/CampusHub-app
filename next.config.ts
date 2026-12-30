import type { NextConfig } from "next";
import immutablePublicAssets from "./public-static-assets.json";
import immutableDemoEventAssets from "./public-demo-event-assets.json";

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "DENY" },
  // Narrow defense in depth without breaking Next hydration/the static theme
  // bootstrap. Full nonce-based script policy remains a separate pilot gate.
  { key: "Content-Security-Policy", value: "base-uri 'none'; object-src 'none'; frame-ancestors 'none'; form-action 'self'" },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=()",
  },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  devIndicators: false,
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: securityHeaders,
      },
        ...immutablePublicAssets.map(asset=>({source:asset.path,headers:[{key:"Cache-Control",value:"public, max-age=31536000, immutable"}]})),
      ...immutableDemoEventAssets.map(asset=>({source:asset.path,headers:[{key:"Cache-Control",value:"public, max-age=31536000, immutable"}]})),
    ];
  },
};

export default nextConfig;
