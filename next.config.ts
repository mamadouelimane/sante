import type { NextConfig } from "next";

// En-têtes de sécurité appliqués à toutes les pages.
const supabase = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL || "";
const supabaseWs = supabase.replace(/^http/, "ws");
// serveur de visioconférence (téléconsultation) : seule origine autorisée en cadre, avec caméra et micro
const visio = new URL(process.env.NEXT_PUBLIC_VISIO_URL || "https://meet.jit.si").origin;
const csp = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'" + (process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : ""),
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data:",
  `connect-src 'self' http://127.0.0.1:7755 http://localhost:7755 https://*.supabase.co wss://*.supabase.co ${supabase} ${supabaseWs}`.trim(),
  "worker-src 'self' blob:",
  "manifest-src 'self'",
  `frame-src ${visio}`,
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "object-src 'none'",
].join("; ");

const isCloudflare = Boolean(
  process.env.WORKERS_CI || process.env.CF_PAGES || process.env.CLOUDFLARE_BUILD,
);

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // serveur local (kit souverain) : application autonome, sans dépendance à Vercel
  ...(process.env.GRAVITY_STANDALONE === "1" ? { output: "standalone" as const } : {}),
  // Cloudflare Workers : évite l'OOM TypeScript (>2 Go) pendant next build (vérifié en CI GitHub Actions) et désactive /_next/image
  ...(isCloudflare ? { typescript: { ignoreBuildErrors: true }, images: { unoptimized: true } } : {}),
  // pièces jointes du dossier (scans, photos) : jusqu'à 5 Mo par fichier
  experimental: { serverActions: { bodySizeLimit: "6mb" } },
  async headers() {
    return [{
      source: "/:path*",
      headers: [
        { key: "Content-Security-Policy", value: csp },
        { key: "X-Frame-Options", value: "DENY" },
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        { key: "Permissions-Policy", value: `camera=(self "${visio}"), microphone=(self "${visio}"), display-capture=(self "${visio}"), geolocation=(self), payment=()` },
        { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
      ],
    }];
  },
};

export default nextConfig;
