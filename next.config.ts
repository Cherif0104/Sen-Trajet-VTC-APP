import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["@electric-sql/pglite"],
  allowedDevOrigins: ["127.0.0.1", "localhost"],
  devIndicators: false,
  outputFileTracingIncludes: {
    "/api/pdf/*/*": ["./public/brand/*.png"],
    // Un déploiement de test relié à la base de production bascule sur une base PGlite en mémoire :
    // les migrations et le moteur PGlite doivent alors être présents dans chaque fonction.
    "/**": ["./drizzle/**/*", "./node_modules/@electric-sql/pglite/dist/*.{js,cjs,wasm,data}"],
  },
  experimental: {
    serverActions: { bodySizeLimit: "4mb" },
  },
  images: {
    formats: ["image/avif", "image/webp"],
    qualities: [75, 90],
  },
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          // camera=(self) : le contrôle des billets navette scanne les QR avec la caméra du chauffeur. La politique
          // du document est celle de la première page chargée (navigation côté client ensuite), d'où une règle globale.
          { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=()" },
          ...(process.env.NODE_ENV === "production" ? [{ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" }] : []),
        ],
      },
      { source: "/navette/sw.js", headers: [{ key: "Service-Worker-Allowed", value: "/navette" }, { key: "Cache-Control", value: "no-cache" }] },
      { source: "/:prefix(d|f|o|api|dossier|gestion-navette)/:path*", headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }] },
      { source: "/images/:path*", headers: [{ key: "Cache-Control", value: "public, max-age=2592000, stale-while-revalidate=86400" }] },
      { source: "/brand/:path*", headers: [{ key: "Cache-Control", value: "public, max-age=2592000, stale-while-revalidate=86400" }] },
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

export default nextConfig;
